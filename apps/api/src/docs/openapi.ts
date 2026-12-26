export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Krikbuzz Live API",
    version: "1.0.0",
    description:
      "Production REST & WebSocket API for Krikbuzz Live — verified real-time cricket match centre with strict data accuracy, predictions, moderated fan chat, and grounded AI.",
  },
  servers: [{ url: "/api" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              details: {},
            },
            required: ["code", "message"],
          },
        },
      },
      AuthResponse: {
        type: "object",
        properties: {
          token: { type: "string" },
          user: {
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              email: { type: "string", format: "email" },
              role: { type: "string", enum: ["FAN", "ADMIN"] },
            },
          },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        summary: "Health check",
        responses: { "200": { description: "Service healthy" } },
      },
    },
    "/provider/status": {
      get: {
        summary: "Get configured cricket provider capabilities and freshness thresholds",
        responses: { "200": { description: "Provider capabilities" } },
      },
    },
    "/auth/signup": {
      post: {
        summary: "Create a FAN account",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password", "name"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 8 },
                  name: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Account created" },
          "409": { description: "Email already exists" },
        },
      },
    },
    "/auth/login": {
      post: {
        summary: "Sign in with email and password",
        responses: {
          "200": { description: "Authenticated" },
          "401": { description: "Invalid credentials" },
        },
      },
    },
    "/matches": {
      get: {
        summary: "List matches with optional status, mode, and format filters",
        parameters: [
          { name: "status", in: "query", schema: { type: "string", enum: ["LIVE", "UPCOMING", "COMPLETED", "INNINGS_BREAK", "DELAYED", "ABANDONED"] } },
          { name: "mode", in: "query", schema: { type: "string", enum: ["LIVE", "REPLAY"] } },
          { name: "format", in: "query", schema: { type: "string", enum: ["TEST", "ODI", "T20", "T10", "OTHER"] } },
        ],
        responses: { "200": { description: "List of normalized matches with freshness metadata" } },
      },
    },
    "/matches/{id}": {
      get: {
        summary: "Get full match details and freshness metadata",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Match details" }, "404": { description: "Not found" } },
      },
    },
    "/matches/{id}/scorecard": {
      get: {
        summary: "Get validated batting, bowling, extras, and fall of wickets scorecard",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Scorecard" } },
      },
    },
    "/matches/{id}/balls": {
      get: {
        summary: "Get deliveries with sequence number strictly greater than `since`",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
          { name: "since", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: { "200": { description: "Deliveries after since" } },
      },
    },
    "/matches/{id}/predictions": {
      post: {
        summary: "Submit an over-runs prediction (locked once over starts)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["innings", "over", "bucket"],
                properties: {
                  innings: { type: "integer" },
                  over: { type: "integer" },
                  bucket: { type: "string", enum: ["0-5", "6-10", "11+"] },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Prediction created" },
          "409": { description: "Duplicate or locked prediction" },
        },
      },
    },
    "/matches/{id}/leaderboard": {
      get: {
        summary: "Get match prediction leaderboard",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Ranked leaderboard" } },
      },
    },
    "/matches/{id}/chat": {
      get: {
        summary: "Get paginated approved fan chat messages",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
          { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
          { name: "cursor", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Paginated chat messages" } },
      },
      post: {
        summary: "Post a fan chat message (5 messages / 10s, moderated)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "201": { description: "Approved message posted" },
          "422": { description: "Rejected by moderation" },
          "429": { description: "Rate limit exceeded" },
        },
      },
    },
    "/matches/{id}/ask": {
      post: {
        summary: "Ask the Match — strictly grounded in validated PostgreSQL match data",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Verified answer or explicit unverifiable refusal" } },
      },
    },
    "/matches/{id}/simulate": {
      post: {
        summary: "Admin-only control for verified historical REPLAY matches (never modifies LIVE matches)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "200": { description: "Replay status updated" },
          "403": { description: "Forbidden (non-admin or LIVE match)" },
        },
      },
    },
    "/news": {
      get: {
        summary: "Get paginated real cricket news articles from authorized news sources",
        parameters: [
          {
            name: "category",
            in: "query",
            schema: {
              type: "string",
              enum: [
                "LATEST",
                "INTERNATIONAL",
                "INDIA",
                "WOMENS",
                "TEST",
                "ODI",
                "T20",
                "LEAGUES",
                "PLAYER",
                "SERIES",
              ],
            },
          },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "pageSize", in: "query", schema: { type: "integer", default: 12 } },
          { name: "q", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Paginated real cricket news articles" } },
      },
    },
    "/news/categories": {
      get: {
        summary: "List supported cricket news categories",
        responses: { "200": { description: "Category metadata list" } },
      },
    },
    "/news/summarize": {
      post: {
        summary: "Generate a strictly grounded AI summary for an existing retrieved cricket news article",
        responses: {
          "200": { description: "AI summary with disclaimer and original source URL" },
          "404": { description: "Article not found in current feed" },
          "422": { description: "AI provider not configured" },
        },
      },
    },
  },
};
