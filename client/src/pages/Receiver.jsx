import { useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import socket from "../socket/socket.js";
import { rtcConfig } from "../config/webrtc.js";

const AudioPlayer = ({ stream, volume, playTrigger, onPlaybackBlocked }) => {
    const audioRef = useRef(null);

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !stream) return;

        // Direct native <audio> playback — bypasses Web Audio entirely so Chrome,
        // Safari, Edge, and Firefox always decode and output the WebRTC stream.
        audio.srcObject = stream;
        audio.muted = false;

        const playPromise = audio.play();
        if (playPromise !== undefined) {
            playPromise
                .then(() => onPlaybackBlocked(false))
                .catch((err) => {
                    console.warn("Audio autoplay blocked:", err);
                    onPlaybackBlocked(true);
                });
        }

        return () => {
            audio.srcObject = null;
        };
    }, [stream, playTrigger, onPlaybackBlocked]);

    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.volume = volume;
        }
    }, [volume]);

    return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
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
    const [audioStats, setAudioStats] = useState({});
    const [playbackBlocked, setPlaybackBlocked] = useState(false);
    const [outputVolume, setOutputVolume] = useState(1);
    const [playTrigger, setPlayTrigger] = useState(0);

    const peerConnections = useRef({});
    const pendingCandidates = useRef({});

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
        setAudioStats((prev) => {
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

    const enableSound = useCallback(() => {
        setPlayTrigger((n) => n + 1);
    }, []);

    // Poll WebRTC inbound-rtp stats so the host has live proof of incoming audio
    useEffect(() => {
        const interval = setInterval(async () => {
            const entries = Object.entries(peerConnections.current);
            if (entries.length === 0) return;

            const updates = {};
            await Promise.all(
                entries.map(async ([participantId, pc]) => {
                    try {
                        const stats = await pc.getStats();
                        let bytesReceived = 0;
                        let audioLevel = 0;
                        stats.forEach((report) => {
                            if (report.type === "inbound-rtp" && report.kind === "audio") {
                                bytesReceived = report.bytesReceived || 0;
                                if (typeof report.audioLevel === "number") {
                                    audioLevel = report.audioLevel;
                                }
                            }
                        });
                        updates[participantId] = {
                            bytesReceived,
                            level: Math.min(100, Math.round(audioLevel * 100 * 2.5)),
                        };
                    } catch {
                        // Peer connection may have closed mid-poll
                    }
                })
            );

            if (Object.keys(updates).length > 0) {
                setAudioStats((prev) => ({ ...prev, ...updates }));
            }
        }, 300);

        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        if (!sessionId) {
            navigate("/");
            return;
        }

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

            socket.off("participant:joined");
            socket.off("webrtc:offer");
            socket.off("webrtc:answer");
            socket.off("webrtc:ice-candidate");
            socket.off("webrtc:mute_status");
            socket.off("participant:left");
        };
    }, [sessionId, navigate, cleanupParticipant]);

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
                if (playbackBlocked) enableSound();
            }}
            className="flex flex-col min-h-screen justify-start items-center px-4 py-8 overflow-y-auto w-full"
        >
            {Object.entries(streams).map(([id, stream]) => (
                <AudioPlayer
                    key={id}
                    stream={stream}
                    volume={outputVolume}
                    playTrigger={playTrigger}
                    onPlaybackBlocked={setPlaybackBlocked}
                />
            ))}

            <div className="w-full max-w-3xl flex flex-col gap-6">
                {playbackBlocked && (
                    <button
                        onClick={enableSound}
                        className="w-full bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-bold py-3.5 px-6 rounded-2xl shadow-lg transition-all animate-pulse"
                    >
                        Audio Output Paused by Browser — Click Here to Enable Sound
                    </button>
                )}

                {/* Header Card */}
                <div className="bg-gray-800 p-6 sm:p-8 rounded-[2rem] border border-gray-700 shadow-2xl relative overflow-hidden flex flex-col gap-5">
                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-amber-500"></div>
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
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

                    <div className="flex items-center gap-3 bg-gray-900/50 px-4 py-2.5 rounded-xl border border-gray-700/50">
                        <span className="text-xs font-bold uppercase tracking-wider text-gray-400 shrink-0">
                            Output Volume
                        </span>
                        <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={outputVolume}
                            onChange={(e) => setOutputVolume(Number(e.target.value))}
                            className="flex-1 h-1.5 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-yellow-500"
                        />
                        <span className="text-xs font-mono text-yellow-400 w-10 text-right">
                            {Math.round(outputVolume * 100)}%
                        </span>
                    </div>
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
                                const stat = audioStats[p.participantId];
                                const kbReceived = stat ? (stat.bytesReceived / 1024).toFixed(1) : "0.0";
                                const level = stat?.level ?? 0;

                                return (
                                    <div
                                        key={p.participantId}
                                        className="flex flex-col gap-4 bg-gray-800 p-5 rounded-2xl border border-gray-700 shadow-lg"
                                    >
                                        <div className="flex items-center gap-4 min-w-0">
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
                                                <p className="text-xs sm:text-sm text-gray-400">
                                                    {getStatusLabel(p.participantId, isMuted, stream)}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Incoming audio level meter & received bytes */}
                                        <div className="flex items-center gap-3 bg-gray-900/50 px-3 py-2 rounded-xl border border-gray-700/50">
                                            <div className="h-2.5 flex-1 bg-gray-800 rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-yellow-400 rounded-full transition-all duration-150"
                                                    style={{ width: `${Math.max(0, level)}%` }}
                                                ></div>
                                            </div>
                                            <span className="text-[11px] font-mono text-gray-400 shrink-0">
                                                {kbReceived} KB
                                            </span>
                                        </div>

                                        <div className="flex gap-2 w-full">
                                            <button
                                                onClick={() => socket.emit("session:mute_remote", { targetId: p.participantId })}
                                                className={`flex-1 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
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
                                                className="flex-1 px-4 py-2.5 bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/30 rounded-xl text-sm font-bold transition-all"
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
