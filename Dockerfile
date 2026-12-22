# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Build arguments for Vite environment variables
ARG VITE_PAYLOAD_URL
ENV VITE_PAYLOAD_URL=${VITE_PAYLOAD_URL}

# Copy package files
COPY package*.json ./

# Install dependencies
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production stage
FROM nginx:alpine AS runner

# Version label for TrueNAS Apps
ARG VERSION=dev
LABEL org.opencontainers.image.version=${VERSION}

# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx configuration
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/snippets /etc/nginx/snippets

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
