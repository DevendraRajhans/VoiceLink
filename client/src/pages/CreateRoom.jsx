import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import QRCode from "react-qr-code";
import socket from "../socket/socket.js";

export default function CreateRoom() {
    const [sessionId, setSessionId] = useState(null);
    const [participants, setParticipants] = useState([]);
    const navigate = useNavigate();
    const hasCreated = useRef(false);

    useEffect(() => {
        if (!hasCreated.current) {
            hasCreated.current = true;
            socket.emit("session:create");
        }

        socket.on("session:created", (data) => {
            setSessionId(data.sessionId);
        });

        socket.on("participant:joined", (data) => {
            setParticipants((prev) => [...prev, data]);
        });

        socket.on("participant:left", (data) => {
            setParticipants((prev) => prev.filter(p => p.participantId !== data.participantId));
        });

        return () => {
            socket.off("session:created");
            socket.off("participant:joined");
            socket.off("participant:left");
        };
    }, []);

    const handleStart = () => {
        navigate("/receiver", { state: { sessionId, initialParticipants: participants } });
    };

    const handleCancel = () => {
        socket.emit("session:leave");
        navigate("/");
    };

    return (
        <div className="flex flex-col min-h-screen justify-center items-center px-4 overflow-y-auto py-8">
            <h2 className="text-3xl font-bold mb-8 mt-auto text-center">Room Created</h2>
            
            {!sessionId ? (
                <div className="animate-pulse flex flex-col items-center">
                    <div className="h-48 w-48 sm:h-56 sm:w-56 bg-gray-800 rounded-2xl mb-6"></div>
                    <div className="h-8 w-32 bg-gray-800 rounded"></div>
                </div>
            ) : (
                <div className="flex flex-col items-center bg-gray-800 p-6 sm:p-8 rounded-3xl shadow-2xl border border-gray-700 relative overflow-hidden w-full max-w-md">
                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-amber-500"></div>
                    
                    <div className="bg-white p-4 rounded-xl mb-6 shadow-inner w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center">
                        <QRCode value={sessionId} size={200} style={{ height: "auto", maxWidth: "100%", width: "100%" }} />
                    </div>
                    <p className="text-gray-400 mb-2 uppercase text-xs sm:text-sm font-bold tracking-wider">Room ID</p>
                    <p className="text-4xl sm:text-5xl font-mono font-bold tracking-widest text-yellow-400 drop-shadow-md">{sessionId}</p>
                    
                    <div className="mt-8 w-full">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-semibold">Connected Mics</h3>
                            <span className="bg-yellow-500 px-3 py-1 rounded-full text-xs sm:text-sm font-bold text-gray-900">{participants.length}</span>
                        </div>
                        
                        {participants.length === 0 ? (
                            <div className="flex items-center justify-center gap-3 text-gray-500 bg-gray-900/50 p-4 rounded-xl border border-gray-800 border-dashed">
                                <div className="w-5 h-5 border-2 border-t-yellow-500 border-yellow-500/30 rounded-full animate-spin"></div>
                                <span className="text-sm">Waiting for phones...</span>
                            </div>
                        ) : (
                            <ul className="flex flex-col gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                                {participants.map((p) => (
                                    <li key={p.participantId} className="bg-gray-900 p-3 rounded-lg text-sm text-gray-300 flex items-center gap-3 border border-gray-700">
                                        <div className="w-2 h-2 bg-yellow-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(234,179,8,0.8)]"></div>
                                        <span className="truncate">{p.username}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <button 
                        onClick={handleStart}
                        className="w-full mt-8 bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-extrabold py-4 rounded-xl transition-all shadow-[0_0_15px_rgba(234,179,8,0.3)]"
                    >
                        Start Audio Receiver
                    </button>
                </div>
            )}
            
            <button 
                onClick={handleCancel} 
                className="mt-8 text-gray-500 hover:text-white font-medium transition-colors border-b border-transparent hover:border-white pb-1 mb-auto text-sm sm:text-base"
            >
                End Room & Return Home
            </button>
        </div>
    );
}
