import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Scanner } from '@yudiel/react-qr-scanner';
import socket from "../socket/socket.js";

const getDeviceId = () => {
    let id = localStorage.getItem("deviceId");
    if (!id) {
        id = Math.random().toString(36).substring(2, 15);
        localStorage.setItem("deviceId", id);
    }
    return id;
};

export default function JoinRoom() {
    const [sessionId, setSessionId] = useState("");
    const [username, setUsername] = useState("");
    const [scanning, setScanning] = useState(false);
    const [error, setError] = useState("");
    const navigate = useNavigate();

    const handleJoin = (e) => {
        e.preventDefault();
        setError("");
        
        if (!sessionId.trim() || !username.trim()) {
            setError("Both Room ID and Username are required.");
            return;
        }

        socket.emit("session:join", { 
            sessionId: sessionId.toUpperCase(), 
            username: username.trim(),
            deviceId: getDeviceId()
        });

        socket.on("session:error", (data) => {
            setError(data.message);
            socket.off("session:error");
            socket.off("session:joined");
        });

        socket.on("session:joined", (data) => {
            socket.off("session:error");
            socket.off("session:joined");
            navigate("/microphone", { 
                state: { 
                    sessionId: data.sessionId, 
                    hostId: data.hostId, 
                    isActive: data.isActive,
                    username: username.trim()
                } 
            });
        });
    };

    const handleScan = (result) => {
        const text = result[0]?.rawValue || result;
        if (text && typeof text === 'string') {
            setScanning(false);
            setSessionId(text);
        }
    };

    return (
        <div className="flex flex-col min-h-screen justify-center items-center px-4 overflow-y-auto py-8">
            <h2 className="text-3xl font-bold mb-8 mt-auto text-white text-center">Join as Mic</h2>
            
            <div className="bg-gray-800 p-6 sm:p-8 rounded-[2rem] border border-gray-700 text-center max-w-sm w-full shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-amber-500"></div>

                {scanning ? (
                    <div className="mb-6 rounded-2xl overflow-hidden border-2 border-yellow-500 shadow-[0_0_15px_rgba(234,179,8,0.3)]">
                        <Scanner onScan={handleScan} />
                        <button 
                            onClick={() => setScanning(false)}
                            className="mt-4 w-full bg-gray-700 hover:bg-gray-600 text-white font-medium py-2 pb-4 text-sm"
                        >
                            Cancel Scan
                        </button>
                    </div>
                ) : (
                    <button 
                        onClick={() => setScanning(true)}
                        className="w-full bg-gray-700 hover:bg-gray-600 text-white font-bold py-4 rounded-xl mb-6 flex items-center justify-center gap-2 transition-all shadow-lg"
                    >
                        <svg className="w-5 h-5 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
                        Scan QR Code
                    </button>
                )}

                <div className="flex items-center gap-4 mb-6">
                    <div className="h-px bg-gray-700 flex-1"></div>
                    <span className="text-gray-500 text-xs font-bold tracking-wider">OR ENTER CODE</span>
                    <div className="h-px bg-gray-700 flex-1"></div>
                </div>
                
                <form onSubmit={handleJoin} className="flex flex-col gap-4">
                    <input 
                        type="text" 
                        placeholder="Enter Room Code" 
                        value={sessionId}
                        onChange={(e) => setSessionId(e.target.value.toUpperCase())}
                        className="w-full bg-gray-900 border border-gray-700 text-white text-center font-mono text-2xl py-4 rounded-xl outline-none focus:border-yellow-500 focus:ring-1 focus:ring-yellow-500 transition-all uppercase tracking-widest"
                        maxLength="6"
                    />

                    <input 
                        type="text" 
                        placeholder="Your Name (e.g., Alex)" 
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full bg-gray-900 border border-gray-700 text-white text-center text-lg py-4 rounded-xl outline-none focus:border-yellow-500 focus:ring-1 focus:ring-yellow-500 transition-all"
                        maxLength="15"
                    />

                    {error && <p className="text-red-400 text-sm font-medium px-2">{error}</p>}
                    
                    <button 
                        type="submit"
                        className="w-full mt-2 bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-extrabold py-4 rounded-xl transition-all shadow-[0_0_15px_rgba(234,179,8,0.3)] disabled:opacity-50 disabled:cursor-not-allowed"
                        disabled={!sessionId || !username}
                    >
                        Connect Microphone
                    </button>
                </form>
            </div>
            
            <button 
                onClick={() => navigate("/")} 
                className="mt-8 text-gray-500 hover:text-white font-medium transition-colors border-b border-transparent hover:border-white pb-1 mb-auto"
            >
                Back to Home
            </button>
        </div>
    );
}
