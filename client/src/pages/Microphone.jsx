import { useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import socket from "../socket/socket.js";
import { rtcConfig } from "../config/webrtc.js";

const GATE_HOLD_MS = 250;

export default function Microphone() {
    const location = useLocation();
    const navigate = useNavigate();

    const sessionId = location.state?.sessionId;
    const hostId = location.state?.hostId;
    const isActiveInit = location.state?.isActive;
    const username = location.state?.username || "Guest";

    const [isMuted, setIsMuted] = useState(true);
    const [status, setStatus] = useState(() =>
        isActiveInit ? "Step 1: Requesting Microphone..." : "Waiting for Host to start the session..."
    );
    const [errorMsg, setErrorMsg] = useState("");
    const [volume, setVolume] = useState(0);
    const [threshold, setThreshold] = useState(0);
    const thresholdRef = useRef(0);

    const peerConnectionRef = useRef(null);
    const audioSenderRef = useRef(null);
    const rawStreamRef = useRef(null);
    const processedStreamRef = useRef(null);
    const pendingCandidates = useRef([]);
    const wakeLockRef = useRef(null);
    const analyserRef = useRef(null);
    const animationRef = useRef(null);
    const gainNodeRef = useRef(null);
    const audioContextRef = useRef(null);
    const mutedRef = useRef(true);
    const gateHoldUntilRef = useRef(0);
    const hasInitializedRef = useRef(false);
    const usingProcessedTrackRef = useRef(false);

    const requestWakeLock = async () => {
        try {
            if ("wakeLock" in navigator) {
                wakeLockRef.current = await navigator.wakeLock.request("screen");
            }
        } catch (err) {
            console.error(`Wake Lock error: ${err.name}, ${err.message}`);
        }
    };

    const releaseWakeLock = useCallback(() => {
        if (wakeLockRef.current !== null) {
            wakeLockRef.current
                .release()
                .catch(() => {})
                .then(() => {
                    wakeLockRef.current = null;
                });
        }
    }, []);

    // Switch seamlessly between the direct raw mic track (default, most reliable)
    // and the Web Audio noise-gated track (only when threshold > 0).
    const syncOutgoingTrack = useCallback(async () => {
        const sender = audioSenderRef.current;
        const rawTrack = rawStreamRef.current?.getAudioTracks()[0];
        const processedTrack = processedStreamRef.current?.getAudioTracks()[0];
        const gainNode = gainNodeRef.current;
        const ctx = audioContextRef.current;

        const wantGate = thresholdRef.current > 0;

        if (wantGate && ctx && ctx.state === "suspended") {
            ctx.resume().catch(() => {});
        }

        if (rawTrack) {
            rawTrack.enabled = !mutedRef.current;
        }
        if (processedTrack) {
            processedTrack.enabled = !mutedRef.current;
        }
        if (gainNode && ctx) {
            gainNode.gain.setTargetAtTime(mutedRef.current || wantGate ? 0 : 1, ctx.currentTime, 0.01);
        }

        if (sender) {
            if (wantGate && processedTrack && !usingProcessedTrackRef.current) {
                try {
                    await sender.replaceTrack(processedTrack);
                    usingProcessedTrackRef.current = true;
                } catch (err) {
                    console.error("Failed to enable noise gate track:", err);
                }
            } else if (!wantGate && rawTrack && usingProcessedTrackRef.current) {
                try {
                    await sender.replaceTrack(rawTrack);
                    usingProcessedTrackRef.current = false;
                } catch (err) {
                    console.error("Failed to restore direct mic track:", err);
                }
            }
        }
    }, []);

    const resumeAudioIfNeeded = useCallback(async () => {
        const ctx = audioContextRef.current;
        if (ctx && ctx.state === "suspended") {
            ctx.resume().catch(() => {});
        }
    }, []);

    const handleLeave = useCallback(() => {
        releaseWakeLock();
        socket.emit("session:leave");
        navigate("/");
    }, [navigate, releaseWakeLock]);

    useEffect(() => {
        if (!sessionId || !hostId) {
            navigate("/");
            return;
        }

        let cancelled = false;
        hasInitializedRef.current = false;

        const initializeWebRTC = async () => {
            if (hasInitializedRef.current || cancelled) return;
            hasInitializedRef.current = true;

            try {
                setStatus("Step 1: Requesting Microphone...");
                const stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                    },
                    video: false,
                });

                if (cancelled) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }

                rawStreamRef.current = stream;

                const rawTrack = stream.getAudioTracks()[0];
                if (rawTrack) {
                    rawTrack.enabled = !mutedRef.current;
                }

                // Passive Web Audio graph for the local volume bar & optional noise gate
                try {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    const audioContext = new AudioCtx();
                    audioContextRef.current = audioContext;

                    const source = audioContext.createMediaStreamSource(stream);
                    const analyser = audioContext.createAnalyser();
                    analyser.fftSize = 256;
                    source.connect(analyser);
                    analyserRef.current = analyser;

                    const gainNode = audioContext.createGain();
                    gainNode.gain.value = 1;
                    gainNodeRef.current = gainNode;

                    const destination = audioContext.createMediaStreamDestination();
                    source.connect(gainNode);
                    gainNode.connect(destination);
                    processedStreamRef.current = destination.stream;

                    const dataArray = new Uint8Array(analyser.fftSize);
                    const updateVolume = () => {
                        if (cancelled) return;
                        if (analyserRef.current) {
                            analyserRef.current.getByteTimeDomainData(dataArray);
                            let sumSquares = 0;
                            for (let i = 0; i < dataArray.length; i++) {
                                const normalized = (dataArray[i] - 128) / 128;
                                sumSquares += normalized * normalized;
                            }
                            const rms = Math.sqrt(sumSquares / dataArray.length);
                            const volPercentage = Math.min(100, Math.round(rms * 250));
                            setVolume(volPercentage);

                            if (
                                usingProcessedTrackRef.current &&
                                !mutedRef.current &&
                                gainNodeRef.current &&
                                audioContextRef.current
                            ) {
                                const now = performance.now();
                                if (volPercentage >= thresholdRef.current) {
                                    gateHoldUntilRef.current = now + GATE_HOLD_MS;
                                    gainNodeRef.current.gain.setTargetAtTime(
                                        1,
                                        audioContextRef.current.currentTime,
                                        0.01
                                    );
                                } else if (now > gateHoldUntilRef.current) {
                                    gainNodeRef.current.gain.setTargetAtTime(
                                        0,
                                        audioContextRef.current.currentTime,
                                        0.03
                                    );
                                }
                            }
                        }
                        animationRef.current = requestAnimationFrame(updateVolume);
                    };
                    updateVolume();
                } catch (audioErr) {
                    console.warn("Web Audio visualizer unavailable, continuing with direct mic:", audioErr);
                }

                socket.emit("webrtc:mute_status", { targetId: hostId, isMuted: mutedRef.current });

                setStatus("Step 2: Connecting to Host...");
                const pc = new RTCPeerConnection(rtcConfig);
                peerConnectionRef.current = pc;

                // Send the RAW microphone track directly — bypasses Web Audio entirely by default
                if (rawTrack) {
                    audioSenderRef.current = pc.addTrack(rawTrack, stream);
                    usingProcessedTrackRef.current = false;
                }

                pc.onicecandidate = (event) => {
                    if (event.candidate) {
                        socket.emit("webrtc:ice-candidate", {
                            targetId: hostId,
                            candidate: event.candidate,
                        });
                    }
                };

                pc.onconnectionstatechange = () => {
                    if (pc.connectionState === "connected") {
                        setStatus("Live! Streaming Audio.");
                        requestWakeLock();
                    } else if (pc.connectionState === "failed") {
                        setStatus("WebRTC Connection Failed!");
                    }
                };

                setStatus("Step 3: Creating Offer...");
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);

                socket.emit("webrtc:offer", {
                    targetId: hostId,
                    sdp: pc.localDescription,
                });

                setStatus("Step 4: Offer Sent. Waiting for Answer...");
            } catch (err) {
                hasInitializedRef.current = false;
                console.error("Error accessing microphone:", err);
                setStatus("Microphone Error!");
                setErrorMsg(`${err.name}: ${err.message}`);
            }
        };

        if (isActiveInit) {
            initializeWebRTC();
        } else {
            socket.on("session:started", () => {
                initializeWebRTC();
            });
            socket.emit("session:check_status", { sessionId });
        }

        socket.on("webrtc:answer", async ({ sdp }) => {
            const pc = peerConnectionRef.current;
            if (!pc) return;
            try {
                setStatus("Step 5: Answer Received. Establishing P2P...");
                await pc.setRemoteDescription(new RTCSessionDescription(sdp));

                for (const candidate of pendingCandidates.current) {
                    try {
                        await pc.addIceCandidate(new RTCIceCandidate(candidate));
                    } catch (err) {
                        console.error("Failed to add queued ICE candidate:", err);
                    }
                }
                pendingCandidates.current = [];
            } catch (err) {
                console.error("Failed to set remote description:", err);
                setStatus("WebRTC Connection Failed!");
            }
        });

        socket.on("webrtc:ice-candidate", async ({ candidate }) => {
            const pc = peerConnectionRef.current;
            if (!pc) return;
            if (pc.remoteDescription) {
                try {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                } catch (err) {
                    console.error("Failed to add ICE candidate:", err);
                }
            } else {
                pendingCandidates.current.push(candidate);
            }
        });

        socket.on("session:mute_remote", async () => {
            mutedRef.current = !mutedRef.current;
            setIsMuted(mutedRef.current);
            if (!mutedRef.current) {
                await resumeAudioIfNeeded();
            }
            await syncOutgoingTrack();
            socket.emit("webrtc:mute_status", { targetId: hostId, isMuted: mutedRef.current });
        });

        socket.on("session:kicked", () => {
            alert("You have been kicked and blocked from this room by the host.");
            handleLeave();
        });

        socket.on("session:destroyed", (data) => {
            alert(data.message);
            navigate("/");
        });

        return () => {
            cancelled = true;
            if (animationRef.current) {
                cancelAnimationFrame(animationRef.current);
            }
            if (processedStreamRef.current) {
                processedStreamRef.current.getTracks().forEach((track) => track.stop());
                processedStreamRef.current = null;
            }
            if (rawStreamRef.current) {
                rawStreamRef.current.getTracks().forEach((track) => track.stop());
                rawStreamRef.current = null;
            }
            if (audioContextRef.current) {
                audioContextRef.current.close().catch(() => {});
                audioContextRef.current = null;
            }
            if (peerConnectionRef.current) {
                peerConnectionRef.current.close();
                peerConnectionRef.current = null;
            }
            audioSenderRef.current = null;
            releaseWakeLock();
            pendingCandidates.current = [];
            socket.off("session:started");
            socket.off("webrtc:answer");
            socket.off("webrtc:ice-candidate");
            socket.off("session:mute_remote");
            socket.off("session:kicked");
            socket.off("session:destroyed");
        };
    }, [sessionId, hostId, isActiveInit, navigate, handleLeave, releaseWakeLock, resumeAudioIfNeeded, syncOutgoingTrack]);

    const toggleMute = async () => {
        await resumeAudioIfNeeded();
        mutedRef.current = !mutedRef.current;
        setIsMuted(mutedRef.current);
        await syncOutgoingTrack();
        socket.emit("webrtc:mute_status", { targetId: hostId, isMuted: mutedRef.current });
    };

    return (
        <div className="flex flex-col min-h-screen justify-center items-center px-4 py-8">
            <div className="bg-gray-800 p-6 sm:p-8 rounded-[2rem] border border-gray-700 text-center max-w-sm w-full shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-amber-500"></div>

                <div
                    className={`w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center mx-auto mb-6 sm:mb-8 relative transition-colors ${
                        isMuted ? "bg-red-500/10" : "bg-yellow-500/10"
                    }`}
                >
                    {!isMuted && status.includes("Live") && (
                        <div className="absolute inset-0 bg-yellow-500/20 rounded-full animate-ping"></div>
                    )}

                    {isMuted ? (
                        <svg className="w-14 h-14 sm:w-16 sm:h-16 text-red-500 relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                            ></path>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"></path>
                        </svg>
                    ) : (
                        <svg className="w-14 h-14 sm:w-16 sm:h-16 text-yellow-500 relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                            ></path>
                        </svg>
                    )}
                </div>

                <h2 className="text-2xl sm:text-3xl font-bold mb-1 tracking-tight truncate">{username}</h2>
                <p className="text-gray-400 mb-6 text-sm">
                    Room <span className="font-mono text-white bg-gray-900 px-2 py-1 rounded ml-1">{sessionId}</span>
                </p>

                <div
                    className={`text-xs sm:text-sm mb-6 py-3 px-4 rounded-xl font-medium border ${
                        isMuted
                            ? "text-red-400 bg-red-400/10 border-red-500/20"
                            : "text-yellow-400 bg-yellow-400/10 border-yellow-500/20"
                    }`}
                >
                    {status}
                </div>

                {errorMsg && (
                    <div className="text-xs text-red-400 mb-6 bg-red-400/10 py-2 px-3 rounded-lg text-left break-words">
                        {errorMsg}
                    </div>
                )}

                {!isMuted && status.includes("Live") && (
                    <div className="w-full flex items-center gap-3 bg-gray-900/50 p-3 rounded-xl mb-6 border border-gray-700/50">
                        <svg className="w-5 h-5 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                            ></path>
                        </svg>
                        <div className="h-3 flex-1 bg-gray-800 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-yellow-400 rounded-full transition-all duration-75"
                                style={{ width: `${Math.max(4, volume)}%` }}
                            ></div>
                        </div>
                    </div>
                )}

                <div className="mt-2 mb-6 w-full text-left">
                    <label className="text-gray-400 text-[10px] font-bold uppercase tracking-wider mb-2 flex justify-between">
                        <span>Noise Gate (Optional)</span>
                        <span className="text-yellow-500">{threshold === 0 ? "Off (Direct Mic)" : `${threshold}%`}</span>
                    </label>
                    <input
                        type="range"
                        min="0"
                        max="60"
                        value={threshold}
                        onChange={(e) => {
                            const val = Number(e.target.value);
                            setThreshold(val);
                            thresholdRef.current = val;
                            syncOutgoingTrack();
                        }}
                        className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-yellow-500"
                    />
                    <p className="text-gray-500 text-[10px] mt-2 leading-tight">
                        Off sends raw microphone audio directly. Raise only if you hear background echo.
                    </p>
                </div>

                <div className="flex gap-3 sm:gap-4">
                    <button
                        onClick={toggleMute}
                        className={`flex-1 font-bold py-3 sm:py-4 rounded-xl transition-all text-sm sm:text-base ${
                            isMuted
                                ? "bg-red-500 hover:bg-red-600 text-white shadow-[0_0_15px_rgba(239,68,68,0.3)]"
                                : "bg-gray-700 hover:bg-gray-600 text-white"
                        }`}
                    >
                        {isMuted ? "Unmute" : "Mute"}
                    </button>
                    <button
                        onClick={handleLeave}
                        className="flex-1 bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/50 font-bold py-3 sm:py-4 rounded-xl transition-all text-sm sm:text-base"
                    >
                        Leave
                    </button>
                </div>
            </div>
        </div>
    );
}
