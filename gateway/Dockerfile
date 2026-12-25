# syntax=docker/dockerfile:1
# Uma só etapa: não há nada para compilar, só a configuração.
FROM nginx:1.30-alpine
COPY nginx.conf /etc/nginx/nginx.conf
USER nginx
EXPOSE 8080 8443
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --start-interval=2s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health"]
