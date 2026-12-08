# ---------- Tier 1: Frontend (Nginx serving static files + reverse proxy) ----------
FROM nginx:1.27-alpine

# Replace the default site config with ours (static files + /api proxy)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy the calculator UI
COPY html/ /usr/share/nginx/html/

EXPOSE 80
# nginx base image already defines: CMD ["nginx", "-g", "daemon off;"]
