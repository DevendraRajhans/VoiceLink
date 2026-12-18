const envTurnUrl = import.meta.env.VITE_TURN_URL;
const envTurnUsername = import.meta.env.VITE_TURN_USERNAME;
const envTurnCredential = import.meta.env.VITE_TURN_CREDENTIAL;

const turnServers = envTurnUrl
    ? [
          {
              urls: envTurnUrl.split(",").map((u) => u.trim()),
              username: envTurnUsername,
              credential: envTurnCredential,
          },
      ]
    : [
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
          },
      ];

export const rtcConfig = {
    iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:global.stun.twilio.com:3478" },
        { urls: "stun:stun.relay.metered.ca:80" },
        ...turnServers,
    ],
};

