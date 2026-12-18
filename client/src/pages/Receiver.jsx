import { useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import socket from "../socket/socket.js";
import { rtcConfig } from "../config/webrtc.js";

const AudioPlayer = ({ stream, getAudioContext, onAudioStateChange }) => {
    const rawAudioRef = useRef(null);

    useEffect(() => {
        const rawAudio = rawAudioRef.current;
        if (!rawAudio || !stream) return;

        // Chromium bug workaround: a remote WebRTC MediaStream must be attached
        // to an <audio> element (even muted) so the browser pulls/decodes frames
        // before feeding the stream into Web Audio's createMediaStreamSource.
        rawAudio.srcObject = stream;
        rawAudio.muted = true;
        rawAudio.play().catch(() => {});

        const audioContext = getAudioContext();
        if (!audioContext) {
            return () => {
                rawAudio.srcObject = null;
            };
        }

        const source = audioContext.createMediaStreamSource(stream);
        const compressor = audioContext.createDynamicsCompressor();

        // Brickwall limiter to prevent acoustic feedback screeching
        compressor.threshold.value = -15;
        compressor.knee.value = 5;
        compressor.ratio.value = 20;
        compressor.attack.value = 0.001;
        compressor.release.value = 0.1;

        source.connect(compressor);
        compressor.connect(audioContext.destination);

        const syncState = () => {
            onAudioStateChange(audioContext.state !== "running");
        };

        audioContext.resume().then(syncState).catch(syncState);

        return () => {
            try {
                source.disconnect();
                compressor.disconnect();
            } catch {
                // Ignore disconnect errors during teardown
            }
            rawAudio.srcObject = null;
        };
    }, [stream, getAudioContext, onAudioStateChange]);

    return <audio ref={rawAudioRef} autoPlay playsInline muted className="hidden" />;
};

export default function Receiver() {
    const location = useLocation();
    const navigate = useNavigate();

    const sessionId = location.state?.sessionId;
    const initialParticipants = location.state?.initialParticipants || [];

    const [participants, setParticipants] = useState(
        () => new Map(initialParticipants.map((p) => [p.participantId, p]))
    );
    const [streams, setStreams] = useState({});
    const [muteStates, setMuteStates] = useState({});
    const [connectionStates, setConnectionStates] = useState({});
    const [audioBlocked, setAudioBlocked] = useState(false);

    const peerConnections = useRef({});
    const pendingCandidates = useRef({});
    const audioContextRef = useRef(null);

    const getAudioContext = useCallback(() => {
        if (!audioContextRef.current || audioContextRef.current.state === "closed") {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            audioContextRef.current = new AudioCtx();
        }
        return audioContextRef.current;
    }, []);

    const cleanupParticipant = useCallback((participantId) => {
        setParticipants((prev) => {
            const next = new Map(prev);
            next.delete(participantId);
            return next;
        });
        setMuteStates((prev) => {
            const next = { ...prev };
            delete next[participantId];
            return next;
        });
        setConnectionStates((prev) => {
            const next = { ...prev };
            delete next[participantId];
            return next;
        });

        if (peerConnections.current[participantId]) {
            peerConnections.current[participantId].close();
            delete peerConnections.current[participantId];
        }
        if (pendingCandidates.current[participantId]) {
            delete pendingCandidates.current[participantId];
        }

        setStreams((prev) => {
            const newStreams = { ...prev };
            delete newStreams[participantId];
            return newStreams;
        });
    }, []);

    const enableAudio = useCallback(async () => {
        const ctx = getAudioContext();
        try {
            if (ctx.state === "suspended") {
                await ctx.resume();
            }
            setAudioBlocked(ctx.state !== "running");
        } catch {
            setAudioBlocked(true);
        }
    }, [getAudioContext]);

    useEffect(() => {
        if (!sessionId) {
            navigate("/");
            return;
        }

        const ctx = getAudioContext();
        const handleStateChange = () => {
            setAudioBlocked(ctx.state !== "running");
        };
        ctx.addEventListener("statechange", handleStateChange);
        ctx.resume().then(handleStateChange).catch(handleStateChange);

        const pcs = peerConnections.current;
        const candidates = pendingCandidates.current;

        socket.emit("session:start");

        socket.on("participant:joined", (data) => {
            setParticipants((prev) => {
                const next = new Map(prev);
                next.set(data.participantId, data);
                return next;
            });
        });

        socket.on("webrtc:offer", async ({ senderId, sdp }) => {
            if (pcs[senderId]) {
                pcs[senderId].close();
                delete pcs[senderId];
            }

            const pc = new RTCPeerConnection(rtcConfig);
            pcs[senderId] = pc;
            setConnectionStates((prev) => ({ ...prev, [senderId]: "connecting" }));

            pc.onconnectionstatechange = () => {
                setConnectionStates((prev) => ({ ...prev, [senderId]: pc.connectionState }));
                if (pc.connectionState === "failed" || pc.connectionState === "closed") {
                    cleanupParticipant(senderId);
                }
            };

            pc.ontrack = (event) => {
                const remoteStream = event.streams?.[0] || new MediaStream([event.track]);
                setStreams((prev) => ({ ...prev, [senderId]: remoteStream }));
            };

            pc.onicecandidate = (event) => {
                if (event.candidate) {
                    socket.emit("webrtc:ice-candidate", {
                        targetId: senderId,
                        candidate: event.candidate,
                    });
                }
            };

            try {
                await pc.setRemoteDescription(new RTCSessionDescription(sdp));

                if (candidates[senderId]) {
                    for (const candidate of candidates[senderId]) {
                        try {
                            await pc.addIceCandidate(new RTCIceCandidate(candidate));
                        } catch (err) {
                            console.error("Failed to add queued ICE candidate:", err);
                        }
                    }
                    delete candidates[senderId];
                }

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);

                socket.emit("webrtc:answer", { targetId: senderId, sdp: pc.localDescription });
            } catch (err) {
                console.error("Failed to handle WebRTC offer:", err);
                setConnectionStates((prev) => ({ ...prev, [senderId]: "failed" }));
            }
        });

        socket.on("webrtc:ice-candidate", async ({ senderId, candidate }) => {
            const pc = pcs[senderId];
            if (pc && pc.remoteDescription) {
                try {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                } catch (err) {
                    console.error("Failed to add ICE candidate:", err);
                }
            } else {
                if (!candidates[senderId]) {
                    candidates[senderId] = [];
                }
                candidates[senderId].push(candidate);
            }
        });

        socket.on("webrtc:mute_status", ({ senderId, isMuted }) => {
            setMuteStates((prev) => ({ ...prev, [senderId]: isMuted }));
        });

        socket.on("participant:left", ({ participantId }) => {
            cleanupParticipant(participantId);
        });

        return () => {
            Object.values(pcs).forEach((pc) => pc.close());
            Object.keys(pcs).forEach((key) => delete pcs[key]);
            Object.keys(candidates).forEach((key) => delete candidates[key]);

            ctx.removeEventListener("statechange", handleStateChange);
            ctx.close().catch(() => {});
            audioContextRef.current = null;

            socket.off("participant:joined");
            socket.off("webrtc:offer");
            socket.off("webrtc:answer");
            socket.off("webrtc:ice-candidate");
            socket.off("webrtc:mute_status");
            socket.off("participant:left");
        };
    }, [sessionId, navigate, cleanupParticipant, getAudioContext]);

    const handleLeave = () => {
        socket.emit("session:leave");
        navigate("/");
    };

    const getStatusLabel = (participantId, isMuted, stream) => {
        const connState = connectionStates[participantId];
        if (connState === "failed") return "Connection Failed";
        if (isMuted) return "Microphone Muted";
        if (stream && (connState === "connected" || !connState)) return "Live & Streaming";
        return "Connecting...";
    };

    return (
        <div
            onClick={() => {
                if (audioBlocked) enableAudio();
            }}
            className="flex flex-col min-h-screen justify-start items-center px-4 py-8 overflow-y-auto w-full"
        >
            {Object.entries(streams).map(([id, stream]) => (
                <AudioPlayer
                    key={id}
                    stream={stream}
                    getAudioContext={getAudioContext}
                    onAudioStateChange={setAudioBlocked}
                />
            ))}

            <div className="w-full max-w-3xl flex flex-col gap-6">
                {audioBlocked && (
                    <button
                        onClick={enableAudio}
                        className="w-full bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-bold py-3.5 px-6 rounded-2xl shadow-lg transition-all animate-pulse"
                    >
                        Audio Output Paused by Browser — Click Here to Enable Sound
                    </button>
                )}

                {/* Header Card */}
                <div className="bg-gray-800 p-6 sm:p-8 rounded-[2rem] border border-gray-700 shadow-2xl relative overflow-hidden flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-amber-500"></div>
                    <div className="text-left w-full sm:w-auto">
                        <h2 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">Audio Receiver</h2>
                        <p className="text-gray-400 text-sm sm:text-base">
                            Room <span className="font-mono text-white bg-gray-900 px-2 py-1 rounded ml-1">{sessionId}</span>
                        </p>
                    </div>
                    <button
                        onClick={handleLeave}
                        className="w-full sm:w-auto bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/50 font-bold py-3 px-6 rounded-xl transition-all whitespace-nowrap"
                    >
                        End Session
                    </button>
                </div>

                {/* Participant List */}
                <div className="flex flex-col gap-4">
                    {participants.size === 0 ? (
                        <div className="text-center text-gray-500 py-12 bg-gray-900/50 rounded-[2rem] border border-gray-800 border-dashed">
                            Waiting for microphones to connect...
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {Array.from(participants.values()).map((p) => {
                                const stream = streams[p.participantId];
                                const isMuted = muteStates[p.participantId] ?? true;

                                return (
                                    <div
                                        key={p.participantId}
                                        className="flex flex-col sm:flex-row sm:items-center gap-4 bg-gray-800 p-5 rounded-2xl border border-gray-700 shadow-lg"
                                    >
                                        <div className="flex items-center gap-4 w-full sm:w-auto flex-1 min-w-0">
                                            <div
                                                className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                                                    isMuted
                                                        ? "bg-red-500/20 text-red-500"
                                                        : "bg-yellow-500/20 text-yellow-500"
                                                }`}
                                            >
                                                {!isMuted && stream ? (
                                                    <svg className="w-6 h-6 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            strokeWidth="2"
                                                            d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                                                        ></path>
                                                    </svg>
                                                ) : (
                                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            strokeWidth="2"
                                                            d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                                                        ></path>
                                                        <path
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            strokeWidth="2"
                                                            d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                                                        ></path>
                                                    </svg>
                                                )}
                                            </div>

                                            <div className="flex-1 min-w-0">
                                                <h3 className="font-bold text-lg truncate">{p.username}</h3>
                                                <p className="text-xs sm:text-sm text-gray-500 truncate">
                                                    {getStatusLabel(p.participantId, isMuted, stream)}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex gap-2 w-full sm:w-auto shrink-0 mt-3 sm:mt-0">
                                            <button
                                                onClick={() => socket.emit("session:mute_remote", { targetId: p.participantId })}
                                                className={`flex-1 sm:flex-none px-4 py-2.5 sm:py-2 rounded-xl text-sm font-bold transition-all ${
                                                    isMuted
                                                        ? "bg-gray-700 hover:bg-gray-600 text-white"
                                                        : "bg-yellow-500/20 hover:bg-yellow-500 text-yellow-500 hover:text-gray-900 border border-yellow-500/30 hover:border-yellow-500"
                                                }`}
                                            >
                                                {isMuted ? "Unmute" : "Force Mute"}
                                            </button>

                                            <button
                                                onClick={() => {
                                                    if (
                                                        confirm(
                                                            `Are you sure you want to kick ${p.username}? They will be blocked from rejoining this room.`
                                                        )
                                                    ) {
                                                        socket.emit("session:kick", {
                                                            targetId: p.participantId,
                                                            deviceId: p.deviceId,
                                                            sessionId,
                                                        });
                                                        cleanupParticipant(p.participantId);
                                                    }
                                                }}
                                                className="flex-1 sm:flex-none px-4 py-2.5 sm:py-2 bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/30 rounded-xl text-sm font-bold transition-all"
                                            >
                                                Kick
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
