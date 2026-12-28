# Smart Krishi AI â€” Backend API

NestJS 11 REST API powering **Smart Krishi AI** across web and mobile clients, featuring Google Gemini integration, Swagger API documentation, MongoDB persistence, and media uploads.

## Ecosystem Repositories

- **Backend API:** [smart-krishi-backend](https://github.com/TanvirAhmed-1/smart-krishi-backend) *(this repo)*
- **Web Frontend:** [smart-krishi-frontend](https://github.com/TanvirAhmed-1/smart-krishi-frontend)
- **Mobile App:** [smart-krishi-mobile](https://github.com/TanvirAhmed-1/smart-krishi-mobile)

## Key Capabilities

- **Modular NestJS Architecture:** Feature modules organized under `src/modules` with DTO validation (`class-validator`, `class-transformer`, `zod`)
- **AI Services:** Google Gemini integration via `@google/genai`
- **API Documentation & Security:** OpenAPI/Swagger (`@nestjs/swagger`), Helmet security headers, rate limiting (`@nestjs/throttler`), and JWT authentication
- **Database & Media:** MongoDB with Mongoose, Multer file handling, and Cloudinary storage

## Tech Stack

- **Framework:** NestJS 11, TypeScript, Express platform
- **Database:** MongoDB, Mongoose
- **AI & Media:** `@google/genai`, Cloudinary, Multer
- **Testing:** Jest (`npm test`)

## Environment Variables

Configure `.env` using `.env.example`:

- `PORT`
- `CORS_ORIGIN`
- `JWT_SECRET`
- `MONGODB_URI`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

## Getting Started

```bash
git clone https://github.com/TanvirAhmed-1/smart-krishi-backend.git
cd smart-krishi-backend
npm install
npm run start:dev
```

Available scripts: `npm run start:dev`, `npm run build`, `npm run start`, `npm test`.