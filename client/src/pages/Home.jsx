import { useState, useEffect } from "react";
import { Link } from "react-router-dom";

export default function Home() {
    const [showTutorial, setShowTutorial] = useState(false);
    const [tutorialPage, setTutorialPage] = useState(1);

    useEffect(() => {
        const hasSeen = localStorage.getItem("hasSeenTutorial");
        if (hasSeen !== "true") {
            setShowTutorial(true);
        }
    }, []);

    const closeTutorial = () => {
        localStorage.setItem("hasSeenTutorial", "true");
        setShowTutorial(false);
    };

    return (
        <div className="flex flex-col min-h-screen justify-center items-center px-4 py-8 relative">
            
            {/* SEO Hidden Text - Google Crawlers will read this but it won't clutter the UI heavily */}
            <h1 className="sr-only">The Browser-Based Wireless Audio Platform for Classrooms, Seminars, and Meetings</h1>
            
            <h2 className="text-5xl sm:text-6xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-amber-500 mb-6 tracking-tight text-center">
                VoiceLink
            </h2>
            
            <p className="text-gray-400 mb-8 text-center max-w-md text-base sm:text-lg px-2">
                The Browser-Based Wireless Audio Platform. Instantly transform any smartphone, laptop, or desktop into a wireless microphone or receiver for classrooms, seminars, and meetings. No installation required.
            </p>
            
            <div className="flex flex-col sm:flex-row gap-6 w-full max-w-md px-2 z-10">
                <Link to="/create" className="flex-1 bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-bold py-4 px-6 rounded-xl text-center transition-all shadow-[0_0_15px_rgba(234,179,8,0.4)] hover:shadow-[0_0_25px_rgba(234,179,8,0.6)] transform hover:-translate-y-1">
                    Create Session (Receiver)
                </Link>
                <Link to="/join" className="flex-1 bg-gray-800 hover:bg-gray-700 border border-gray-600 text-white font-semibold py-4 px-6 rounded-xl text-center transition-all shadow-lg hover:shadow-gray-700/50 transform hover:-translate-y-1">
                    Join Session (Microphone)
                </Link>
            </div>

            <button 
                onClick={() => { setTutorialPage(1); setShowTutorial(true); }}
                className="mt-12 text-sm text-yellow-500/70 hover:text-yellow-400 underline decoration-yellow-500/30 underline-offset-4 transition-colors"
            >
                How to use VoiceLink?
            </button>

            {/* Tutorial Modal */}
            {showTutorial && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-gray-800 w-full max-w-lg rounded-3xl border border-gray-700 shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
                        <div className="h-2 w-full bg-gradient-to-r from-yellow-400 to-amber-500"></div>
                        
                        <div className="p-8">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-2xl font-bold text-white">How to Use VoiceLink</h3>
                                <button onClick={closeTutorial} className="text-gray-400 hover:text-white bg-gray-700/50 hover:bg-gray-700 rounded-full w-8 h-8 flex items-center justify-center transition-colors">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                                </button>
                            </div>

                            {tutorialPage === 1 && (
                                <div className="space-y-4">
                                    <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-6 flex flex-col items-center text-center gap-4">
                                        <div className="w-16 h-16 bg-gray-900 rounded-full flex items-center justify-center border-2 border-yellow-500">
                                            <svg className="w-8 h-8 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"></path></svg>
                                        </div>
                                        <div>
                                            <h4 className="text-lg font-bold text-yellow-400 mb-2">Step 1: On your Computer</h4>
                                            <p className="text-gray-300 text-sm">Open this website on your PC or Laptop and click <strong>Create Room</strong>. This will generate a unique 6-letter Room Code and a QR Code.</p>
                                        </div>
                                    </div>
                                </div>
                            )}
                            
                            {tutorialPage === 2 && (
                                <div className="space-y-4">
                                    <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-6 flex flex-col items-center text-center gap-4">
                                        <div className="w-16 h-16 bg-gray-900 rounded-full flex items-center justify-center border-2 border-yellow-500">
                                            <svg className="w-8 h-8 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"></path></svg>
                                        </div>
                                        <div>
                                            <h4 className="text-lg font-bold text-yellow-400 mb-2">Step 2: On your Phone</h4>
                                            <p className="text-gray-300 text-sm">Open your phone's browser, go to this website, and click <strong>Join Room</strong>. Enter the Room Code (or scan the QR). Your phone is now a wireless mic!</p>
                                        </div>
                                    </div>
                                </div>
                            )}
                            
                            {tutorialPage === 3 && (
                                <div className="space-y-4">
                                    <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-6 flex flex-col items-center text-left gap-4">
                                        <div className="w-16 h-16 bg-gray-900 rounded-full flex items-center justify-center border-2 border-yellow-500 mx-auto">
                                            <svg className="w-8 h-8 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>
                                        </div>
                                        <div className="w-full">
                                            <h4 className="text-lg font-bold text-yellow-400 mb-3 text-center">Pro Features</h4>
                                            <ul className="text-gray-300 text-sm space-y-3">
                                                <li className="flex items-start gap-3">
                                                    <span className="text-yellow-500 font-bold mt-0.5">✓</span> 
                                                    <span className="flex-1"><strong className="text-white">Unlimited Mics:</strong> Connect as many phones as you want to a single room!</span>
                                                </li>
                                                <li className="flex items-start gap-3">
                                                    <span className="text-yellow-500 font-bold mt-0.5">✓</span> 
                                                    <span className="flex-1"><strong className="text-white">Host Controls:</strong> The PC host can instantly mute or kick any connected microphone.</span>
                                                </li>
                                                <li className="flex items-start gap-3">
                                                    <span className="text-yellow-500 font-bold mt-0.5">✓</span> 
                                                    <span className="flex-1"><strong className="text-white">Works in Background:</strong> You can lock your phone screen and the mic will keep working.</span>
                                                </li>
                                            </ul>
                                        </div>
                                    </div>
                                </div>
                            )}
                            
                            {tutorialPage === 4 && (
                                <div className="space-y-4">
                                    <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-6 flex flex-col items-center text-left gap-4">
                                        <div className="w-16 h-16 bg-gray-900 rounded-full flex items-center justify-center border-2 border-yellow-500 mx-auto">
                                            <svg className="w-8 h-8 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"></path></svg>
                                        </div>
                                        <div className="w-full">
                                            <h4 className="text-lg font-bold text-yellow-400 mb-3 text-center">Epic Use Cases</h4>
                                            <ul className="text-gray-300 text-sm space-y-3">
                                                <li className="flex items-start gap-3">
                                                    <span className="text-yellow-500 font-bold mt-0.5">🎤</span> 
                                                    <span className="flex-1"><strong className="text-white">Interactive Seminars:</strong> Audience members scan your QR code to ask questions. No more running around passing a single microphone!</span>
                                                </li>
                                                <li className="flex items-start gap-3">
                                                    <span className="text-yellow-500 font-bold mt-0.5">🏢</span> 
                                                    <span className="flex-1"><strong className="text-white">Office Meetings:</strong> Only one conference room mic? Everyone can join via their phone so the host can hear the whole table clearly.</span>
                                                </li>
                                                <li className="flex items-start gap-3">
                                                    <span className="text-yellow-500 font-bold mt-0.5">🏫</span> 
                                                    <span className="flex-1"><strong className="text-white">Classrooms & Events:</strong> Forgot the wireless mic? The teacher or event host can instantly project their voice to the main speaker system using their phone.</span>
                                                </li>
                                            </ul>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center justify-between mt-8">
                                <div className="flex gap-2">
                                    <div className={`w-2.5 h-2.5 rounded-full ${tutorialPage === 1 ? 'bg-yellow-500' : 'bg-gray-600'}`}></div>
                                    <div className={`w-2.5 h-2.5 rounded-full ${tutorialPage === 2 ? 'bg-yellow-500' : 'bg-gray-600'}`}></div>
                                    <div className={`w-2.5 h-2.5 rounded-full ${tutorialPage === 3 ? 'bg-yellow-500' : 'bg-gray-600'}`}></div>
                                    <div className={`w-2.5 h-2.5 rounded-full ${tutorialPage === 4 ? 'bg-yellow-500' : 'bg-gray-600'}`}></div>
                                </div>

                                <div className="flex gap-3">
                                    {tutorialPage < 4 ? (
                                        <button 
                                            onClick={() => setTutorialPage(tutorialPage + 1)} 
                                            className="bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-bold py-2.5 px-6 rounded-lg transition-colors"
                                        >
                                            Next Step
                                        </button>
                                    ) : (
                                        <button 
                                            onClick={closeTutorial} 
                                            className="bg-green-500 hover:bg-green-400 text-gray-900 font-bold py-2.5 px-6 rounded-lg transition-colors"
                                        >
                                            Got it, let's go!
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            
        </div>
    );
}
