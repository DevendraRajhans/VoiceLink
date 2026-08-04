import { Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import CreateRoom from "./pages/CreateRoom";
import JoinRoom from "./pages/JoinRoom";
import Receiver from "./pages/Receiver";
import Microphone from "./pages/Microphone";

function App() {
  return (
    <div className="min-h-screen text-white font-sans selection:bg-yellow-500 selection:text-black">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/create" element={<CreateRoom />} />
        <Route path="/join" element={<JoinRoom />} />
        <Route path="/receiver" element={<Receiver />} />
        <Route path="/microphone" element={<Microphone />} />
      </Routes>
    </div>
  );
}

export default App;