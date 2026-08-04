import { Link } from "react-router-dom";

export default function Home() {
    return (
        <div className="flex flex-col min-h-screen justify-center items-center px-4 py-8">
            <h1 className="text-5xl sm:text-6xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-amber-500 mb-6 tracking-tight text-center">
                VoiceLink
            </h1>
            <p className="text-gray-400 mb-12 text-center max-w-md text-base sm:text-lg px-2">
                Turn your smartphone into a wireless microphone. Create a room on your computer and join from your phone.
            </p>
            <div className="flex flex-col sm:flex-row gap-6 w-full max-w-md px-2">
                <Link to="/create" className="flex-1 bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-bold py-4 px-6 rounded-xl text-center transition-all shadow-[0_0_15px_rgba(234,179,8,0.4)] hover:shadow-[0_0_25px_rgba(234,179,8,0.6)] transform hover:-translate-y-1">
                    Create Room (Laptop)
                </Link>
                <Link to="/join" className="flex-1 bg-gray-800 hover:bg-gray-700 border border-gray-600 text-white font-semibold py-4 px-6 rounded-xl text-center transition-all shadow-lg hover:shadow-gray-700/50 transform hover:-translate-y-1">
                    Join Room (Phone)
                </Link>
            </div>
        </div>
    );
}
