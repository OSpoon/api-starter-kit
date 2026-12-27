access_log /dev/stdout safe_access;
root /usr/share/nginx/html;
index index.html;
client_max_body_size 20m;

include /etc/nginx/conf.d/security-headers.inc;

gzip on;
gzip_vary on;
gzip_proxied any;
gzip_comp_level 6;
gzip_min_length 1024;
gzip_types text/plain text/css text/xml text/javascript
           application/javascript application/json
           application/xml application/xml+rss
           image/svg+xml;

location /api/ {
  proxy_pass http://backend:13333;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_read_timeout 310s;
  proxy_send_timeout 90s;
}

location /assets/ {
  expires 1y;
  include /etc/nginx/conf.d/security-headers.inc;
  add_header Cache-Control "public, immutable";
  access_log off;
}

location ~* \.(?:ico|png|jpg|jpeg|gif|webp|svg|css|js|woff2?)$ {
  expires 30d;
  include /etc/nginx/conf.d/security-headers.inc;
  add_header Cache-Control "public";
  access_log off;
}

location = /index.html {
  expires -1;
  include /etc/nginx/conf.d/security-headers.inc;
  add_header Cache-Control "no-store, no-cache, must-revalidate, proxy-revalidate";
  add_header Pragma "no-cache";
}

location / {
  try_files $uri $uri/ /index.html;
}
