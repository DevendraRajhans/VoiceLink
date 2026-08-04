import { useEffect } from "react";
import socket from "./socket/socket.js";

function App() {

  useEffect(() => {

    socket.on("connect", () => {
      console.log(" Connected:", socket.id);
    });

    socket.on("disconnect", () => {
      console.log(" Disconnected");
    });

    return () => {
      socket.off("connect");
      socket.off("disconnect");
    };

  }, []);

  return (
    <div className="flex h-screen justify-center items-center">
      <h1 className="text-4xl font-bold text-blue-500">
        VoiceLink
      </h1>
    </div>
  );
}

export default App;