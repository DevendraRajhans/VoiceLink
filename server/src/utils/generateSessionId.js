const CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const SESSION_ID_LENGTH = 6;

const generateSessionId = (sessions) => {
  let sessionId;

  do {
    sessionId = "";

    for (let i = 0; i < SESSION_ID_LENGTH; i++) {
      const randomIndex = Math.floor(Math.random() * CHARACTERS.length);
      sessionId += CHARACTERS[randomIndex];
    }

  } while (sessions[sessionId]);

  return sessionId;
};

export default generateSessionId;