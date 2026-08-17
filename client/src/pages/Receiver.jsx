import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import socket from "../socket/socket.js";

const AudioPlayer = ({ stream }) => {
    const audioRef = useRef(null);
    const audioContextRef = useRef(null);
    
    useEffect(() => {
        if (audioRef.current && stream) {
            // Clean up existing context if stream changes
            if (audioContextRef.current) {
                audioContextRef.current.close();
            }
            
            const audioContext = new (window.AudioContext || window.webkitAudioContext)();
            audioContextRef.current = audioContext;
            
            const source = audioContext.createMediaStreamSource(stream);
            const compressor = audioContext.createDynamicsCompressor();
            
            // Ultra-Aggressive Brickwall Limiter (Stops Acoustic Feedback Screeching)
            compressor.threshold.value = -15; // Start crushing volume at -15dB
            compressor.knee.value = 5;
            compressor.ratio.value = 20; // 20:1 ratio (brickwall limit)
            compressor.attack.value = 0.001; // React instantly (1ms)
            compressor.release.value = 0.1; // Fast release
            
            const destination = audioContext.createMediaStreamDestination();
            
            source.connect(compressor);
            compressor.connect(destination);
            
            audioRef.current.srcObject = destination.stream;
        }
        
        return () => {
            if (audioContextRef.current) {
                audioContextRef.current.close().catch(() => {});
                audioContextRef.current = null;
            }
        };
    }, [stream]);
    
    return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
};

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

export default function Receiver() {
    const location = useLocation();
    const navigate = useNavigate();
    
    const sessionId = location.state?.sessionId;
    const initialParticipants = location.state?.initialParticipants || [];

    const [participants, setParticipants] = useState(new Map(initialParticipants.map(p => [p.participantId, p])));
    const [streams, setStreams] = useState({});
    const [muteStates, setMuteStates] = useState({});
    
    const peerConnections = useRef({});
    const pendingCandidates = useRef({}); 

    useEffect(() => {
        if (!sessionId) {
            navigate("/");
            return;
        }

        socket.emit("session:start");

        socket.on("participant:joined", (data) => {
            setParticipants(prev => {
                const next = new Map(prev);
                next.set(data.participantId, data);
                return next;
            });
        });

        socket.on("webrtc:offer", async ({ senderId, sdp }) => {
            const pc = new RTCPeerConnection(rtcConfig);
            peerConnections.current[senderId] = pc;

            pc.onconnectionstatechange = () => {
                if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
                    cleanupParticipant(senderId);
                }
            };

            pc.ontrack = (event) => {
                setStreams(prev => ({ ...prev, [senderId]: event.streams[0] }));
            };

            pc.onicecandidate = (event) => {
                if (event.candidate) {
                    socket.emit("webrtc:ice-candidate", {
                        targetId: senderId,
                        candidate: event.candidate
                    });
                }
            };

            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            
            if (pendingCandidates.current[senderId]) {
                for (const candidate of pendingCandidates.current[senderId]) {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                }
                delete pendingCandidates.current[senderId];
            }

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            socket.emit("webrtc:answer", { targetId: senderId, sdp: pc.localDescription });
        });

        socket.on("webrtc:ice-candidate", async ({ senderId, candidate }) => {
            const pc = peerConnections.current[senderId];
            if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } else {
                if (!pendingCandidates.current[senderId]) {
                    pendingCandidates.current[senderId] = [];
                }
                pendingCandidates.current[senderId].push(candidate);
            }
        });

        socket.on("webrtc:mute_status", ({ senderId, isMuted }) => {
            setMuteStates(prev => ({ ...prev, [senderId]: isMuted }));
        });

        socket.on("participant:left", ({ participantId }) => {
            cleanupParticipant(participantId);
        });

        const cleanupParticipant = (participantId) => {
            setParticipants(prev => {
                const next = new Map(prev);
                next.delete(participantId);
                return next;
            });
            setMuteStates(prev => {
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
            
            setStreams(prev => {
                const newStreams = { ...prev };
                delete newStreams[participantId];
                return newStreams;
            });
        };

        return () => {
            Object.values(peerConnections.current).forEach(pc => pc.close());
            pendingCandidates.current = {};
            socket.off("participant:joined");
            socket.off("webrtc:offer");
            socket.off("webrtc:answer");
            socket.off("webrtc:ice-candidate");
            socket.off("webrtc:mute_status");
            socket.off("participant:left");
        };
    }, [sessionId, navigate]);

    const handleLeave = () => {
        socket.emit("session:leave");
        navigate("/");
    };

    return (
        <div className="flex flex-col min-h-screen justify-start items-center px-4 py-8 overflow-y-auto w-full">
            {Object.entries(streams).map(([id, stream]) => (
                <AudioPlayer key={stream.id} stream={stream} />
            ))}

            <div className="w-full max-w-3xl flex flex-col gap-6">
                
                {/* Header Card */}
                <div className="bg-gray-800 p-6 sm:p-8 rounded-[2rem] border border-gray-700 shadow-2xl relative overflow-hidden flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-amber-500"></div>
                    <div className="text-left w-full sm:w-auto">
                        <h2 className="text-2xl sm:text-3xl font-bold mb-2 tracking-tight">Audio Receiver</h2>
                        <p className="text-gray-400 text-sm sm:text-base">Room <span className="font-mono text-white bg-gray-900 px-2 py-1 rounded ml-1">{sessionId}</span></p>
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
                                const isMuted = muteStates[p.participantId] || false;
                                
                                return (
                                    <div key={p.participantId} className="flex flex-col sm:flex-row sm:items-center gap-4 bg-gray-800 p-5 rounded-2xl border border-gray-700 shadow-lg">
                                        <div className="flex items-center gap-4 w-full sm:w-auto flex-1 min-w-0">
                                            <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${isMuted ? 'bg-red-500/20 text-red-500' : 'bg-yellow-500/20 text-yellow-500'}`}>
                                                {!isMuted && stream ? (
                                                    <svg className="w-6 h-6 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path></svg>
                                                ) : (
                                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"></path></svg>
                                                )}
                                            </div>
                                            
                                            <div className="flex-1 min-w-0">
                                                <h3 className="font-bold text-lg truncate">{p.username}</h3>
                                                <p className="text-xs sm:text-sm text-gray-500 truncate">{isMuted ? 'Microphone Muted' : (stream ? 'Live & Streaming' : 'Connecting...')}</p>
                                            </div>
                                        </div>
                                        
                                        <div className="flex gap-2 w-full sm:w-auto shrink-0 mt-3 sm:mt-0">
                                            <button 
                                                onClick={() => socket.emit("session:mute_remote", { targetId: p.participantId })}
                                                className={`flex-1 sm:flex-none px-4 py-2.5 sm:py-2 rounded-xl text-sm font-bold transition-all ${isMuted ? 'bg-gray-700 hover:bg-gray-600 text-white' : 'bg-yellow-500/20 hover:bg-yellow-500 text-yellow-500 hover:text-gray-900 border border-yellow-500/30 hover:border-yellow-500'}`}
                                            >
                                                {isMuted ? 'Unmute' : 'Force Mute'}
                                            </button>
                                            
                                            <button 
                                                onClick={() => {
                                                    if(confirm(`Are you sure you want to kick ${p.username}? They will be blocked from rejoining this room.`)) {
                                                        socket.emit("session:kick", { targetId: p.participantId, deviceId: p.deviceId, sessionId });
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
