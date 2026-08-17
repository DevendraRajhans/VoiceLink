import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import socket from "../socket/socket.js";

const rtcConfig = { 
    iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:global.stun.twilio.com:3478" },
        { urls: "stun:stun.relay.metered.ca:80" },
        {
            urls: "turn:global.relay.metered.ca:80",
            username: "3b858ac97718b43e5b04738b",
            credential: "iz47+Jh0EIi8sPAH",
        },
        {
            urls: "turn:global.relay.metered.ca:80?transport=tcp",
            username: "3b858ac97718b43e5b04738b",
            credential: "iz47+Jh0EIi8sPAH",
        },
        {
            urls: "turn:global.relay.metered.ca:443",
            username: "3b858ac97718b43e5b04738b",
            credential: "iz47+Jh0EIi8sPAH",
        },
        {
            urls: "turns:global.relay.metered.ca:443?transport=tcp",
            username: "3b858ac97718b43e5b04738b",
            credential: "iz47+Jh0EIi8sPAH",
        }
    ] 
};

export default function Microphone() {
    const location = useLocation();
    const navigate = useNavigate();
    
    // Extract everything from state
    const sessionId = location.state?.sessionId;
    const hostId = location.state?.hostId;
    const isActiveInit = location.state?.isActive; 
    const username = location.state?.username || "Guest";

    const [isMuted, setIsMuted] = useState(true);
    const [status, setStatus] = useState("Waiting for Host...");
    const [errorMsg, setErrorMsg] = useState("");
    const [volume, setVolume] = useState(0);
    const [threshold, setThreshold] = useState(15);
    const thresholdRef = useRef(15);
    
    const peerConnectionRef = useRef(null);
    const localStreamRef = useRef(null);
    const pendingCandidates = useRef([]);
    const wakeLockRef = useRef(null);
    const analyserRef = useRef(null);
    const animationRef = useRef(null);
    const gainNodeRef = useRef(null);
    const audioContextRef = useRef(null);
    const mutedRef = useRef(true);
    const rawStreamRef = useRef(null);

    const requestWakeLock = async () => {
        try {
            if ('wakeLock' in navigator) {
                wakeLockRef.current = await navigator.wakeLock.request('screen');
            }
        } catch (err) {
            console.error(`Wake Lock error: ${err.name}, ${err.message}`);
        }
    };

    const releaseWakeLock = () => {
        if (wakeLockRef.current !== null) {
            wakeLockRef.current.release().catch(() => {}).then(() => {
                wakeLockRef.current = null;
            });
        }
    };

    useEffect(() => {
        if (!sessionId || !hostId) {
            navigate("/");
            return;
        }

        const initializeWebRTC = async () => {
            try {
                setStatus("Step 1: Requesting Microphone...");
                const stream = await navigator.mediaDevices.getUserMedia({ 
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                        googHighpassFilter: true, // Cuts out low-frequency rumbles
                        googNoiseSuppression: true, // AI noise suppression
                        googEchoCancellation: true, // Aggressive echo cancellation
                        googTypingNoiseDetection: true // Cuts out sharp background snaps/typing
                    }, 
                    video: false 
                });
                rawStreamRef.current = stream;

                const audioContext = new (window.AudioContext || window.webkitAudioContext)();
                audioContextRef.current = audioContext;
                
                const source = audioContext.createMediaStreamSource(stream);
                const analyser = audioContext.createAnalyser();
                analyser.fftSize = 256;
                source.connect(analyser);
                analyserRef.current = analyser;

                const gainNode = audioContext.createGain();
                gainNode.gain.value = 0; // Muted by default
                gainNodeRef.current = gainNode;

                const destination = audioContext.createMediaStreamDestination();
                source.connect(gainNode);
                gainNode.connect(destination);

                const processedStream = destination.stream;
                localStreamRef.current = processedStream; // WebRTC sends this

                socket.emit("webrtc:mute_status", { targetId: hostId, isMuted: true });

                const updateVolume = () => {
                    if (analyserRef.current) {
                        const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
                        analyserRef.current.getByteFrequencyData(dataArray);
                        let sum = 0;
                        for (let i = 0; i < dataArray.length; i++) {
                            sum += dataArray[i];
                        }
                        const average = sum / dataArray.length;
                        const volPercentage = Math.min(100, Math.round((average / 255) * 100 * 2));
                        setVolume(volPercentage);

                        // --- AI NOISE GATE LOGIC ---
                        if (!mutedRef.current && gainNodeRef.current && audioContextRef.current) {
                            if (volPercentage > thresholdRef.current) {
                                // User speaking: Open mic instantly
                                gainNodeRef.current.gain.setTargetAtTime(1, audioContextRef.current.currentTime, 0.01);
                            } else {
                                // Quiet: Close mic INSTANTLY (0.01s) to ruthlessly cut off room echo
                                gainNodeRef.current.gain.setTargetAtTime(0, audioContextRef.current.currentTime, 0.01);
                            }
                        }
                    }
                    animationRef.current = requestAnimationFrame(updateVolume);
                };
                updateVolume();

                setStatus("Step 2: Connecting to Host...");
                const pc = new RTCPeerConnection(rtcConfig);
                peerConnectionRef.current = pc;

                processedStream.getTracks().forEach(track => pc.addTrack(track, processedStream));

                pc.onicecandidate = (event) => {
                    if (event.candidate) {
                        socket.emit("webrtc:ice-candidate", {
                            targetId: hostId,
                            candidate: event.candidate
                        });
                    }
                };

                pc.onconnectionstatechange = () => {
                    if (pc.connectionState === 'connected') {
                        setStatus("Live! Streaming Audio.");
                        requestWakeLock();
                    } else if (pc.connectionState === 'failed') {
                        setStatus("WebRTC Connection Failed!");
                    }
                };

                setStatus("Step 3: Creating Offer...");
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);

                socket.emit("webrtc:offer", {
                    targetId: hostId,
                    sdp: pc.localDescription
                });
                
                setStatus("Step 4: Offer Sent. Waiting for Answer...");

            } catch (err) {
                console.error("Error accessing microphone:", err);
                setStatus("Microphone Error!");
                setErrorMsg(`${err.name}: ${err.message}`);
            }
        };

        if (isActiveInit) {
            initializeWebRTC();
        } else {
            setStatus("Waiting for Host to start the session...");
            socket.on("session:started", () => {
                initializeWebRTC();
            });
        }

        socket.on("webrtc:answer", async ({ sdp }) => {
            const pc = peerConnectionRef.current;
            if (pc) {
                setStatus("Step 5: Answer Received. Establishing P2P...");
                await pc.setRemoteDescription(new RTCSessionDescription(sdp));
                
                for (const candidate of pendingCandidates.current) {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                }
                pendingCandidates.current = [];
            }
        });

        socket.on("webrtc:ice-candidate", async ({ candidate }) => {
            const pc = peerConnectionRef.current;
            if (pc) {
                if (pc.remoteDescription) {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                } else {
                    pendingCandidates.current.push(candidate);
                }
            }
        });

        socket.on("session:mute_remote", () => {
            mutedRef.current = !mutedRef.current;
            setIsMuted(mutedRef.current);
            if (mutedRef.current && gainNodeRef.current && audioContextRef.current) {
                gainNodeRef.current.gain.setTargetAtTime(0, audioContextRef.current.currentTime, 0.01);
            }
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
            if (animationRef.current) {
                cancelAnimationFrame(animationRef.current);
            }
            if (localStreamRef.current) {
                localStreamRef.current.getTracks().forEach(track => track.stop());
            }
            if (rawStreamRef.current) {
                rawStreamRef.current.getTracks().forEach(track => track.stop());
            }
            if (audioContextRef.current) {
                audioContextRef.current.close();
            }
            if (peerConnectionRef.current) {
                peerConnectionRef.current.close();
            }
            releaseWakeLock();
            pendingCandidates.current = [];
            socket.off("session:started");
            socket.off("webrtc:answer");
            socket.off("webrtc:ice-candidate");
            socket.off("session:mute_remote");
            socket.off("session:kicked");
            socket.off("session:destroyed");
        };
    }, [sessionId, hostId, isActiveInit, navigate]);

    const toggleMute = () => {
        if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
            audioContextRef.current.resume();
        }
        mutedRef.current = !mutedRef.current;
        setIsMuted(mutedRef.current);
        if (mutedRef.current && gainNodeRef.current && audioContextRef.current) {
            gainNodeRef.current.gain.setTargetAtTime(0, audioContextRef.current.currentTime, 0.01);
        }
        socket.emit("webrtc:mute_status", { targetId: hostId, isMuted: mutedRef.current });
    };

    const handleLeave = () => {
        releaseWakeLock();
        socket.emit("session:leave");
        navigate("/");
    };

    return (
        <div className="flex flex-col min-h-screen justify-center items-center px-4 py-8">
            <div className="bg-gray-800 p-6 sm:p-8 rounded-[2rem] border border-gray-700 text-center max-w-sm w-full shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-amber-500"></div>

                <div className={`w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center mx-auto mb-6 sm:mb-8 relative transition-colors ${isMuted ? 'bg-red-500/10' : 'bg-yellow-500/10'}`}>
                    {(!isMuted && status.includes("Live")) && <div className="absolute inset-0 bg-yellow-500/20 rounded-full animate-ping"></div>}
                    
                    {isMuted ? (
                        <svg className="w-14 h-14 sm:w-16 sm:h-16 text-red-500 relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"></path></svg>
                    ) : (
                        <svg className="w-14 h-14 sm:w-16 sm:h-16 text-yellow-500 relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path></svg>
                    )}
                </div>
                
                <h2 className="text-2xl sm:text-3xl font-bold mb-1 tracking-tight truncate">{username}</h2>
                <p className="text-gray-400 mb-6 text-sm">Room <span className="font-mono text-white bg-gray-900 px-2 py-1 rounded ml-1">{sessionId}</span></p>

                <div className={`text-xs sm:text-sm mb-6 py-3 px-4 rounded-xl font-medium border ${isMuted ? 'text-red-400 bg-red-400/10 border-red-500/20' : 'text-yellow-400 bg-yellow-400/10 border-yellow-500/20'}`}>
                    {status}
                </div>
                
                {errorMsg && (
                    <div className="text-xs text-red-400 mb-6 bg-red-400/10 py-2 px-3 rounded-lg text-left break-words">
                        {errorMsg}
                    </div>
                )}

                {(!isMuted && status.includes("Live")) && (
                    <div className="w-full flex items-center gap-3 bg-gray-900/50 p-3 rounded-xl mb-6 border border-gray-700/50">
                        <svg className="w-5 h-5 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path></svg>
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
                        <span>Noise Gate (Anti-Echo)</span>
                        <span className="text-yellow-500">{threshold}%</span>
                    </label>
                    <input 
                        type="range" 
                        min="2" max="60" 
                        value={threshold} 
                        onChange={(e) => {
                            const val = Number(e.target.value);
                            setThreshold(val);
                            thresholdRef.current = val;
                        }}
                        className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-yellow-500"
                    />
                    <p className="text-gray-500 text-[10px] mt-2 leading-tight">
                        Increase slider until the background echo stops. If your voice cuts out, lower it.
                    </p>
                </div>

                <div className="flex gap-3 sm:gap-4">
                    <button 
                        onClick={toggleMute}
                        className={`flex-1 font-bold py-3 sm:py-4 rounded-xl transition-all text-sm sm:text-base ${isMuted ? 'bg-red-500 hover:bg-red-600 text-white shadow-[0_0_15px_rgba(239,68,68,0.3)]' : 'bg-gray-700 hover:bg-gray-600 text-white'}`}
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
