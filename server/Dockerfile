FROM node:20-alpine

WORKDIR /app

# 서버 의존성
COPY server/package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

# 서버 코드
COPY server/ ./

# (선택) 같은 이미지에 클라이언트 정적 파일까지 포함 — client/ 폴더가 있을 때만 복사됩니다.
COPY client/ /client/

ENV PORT=8080 \
    SERVE_CLIENT=true \
    NODE_ENV=production

EXPOSE 8080
CMD ["node", "src/index.js"]
