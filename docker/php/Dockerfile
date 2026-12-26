FROM php:8.5-fpm-alpine

# PHP-Erweiterungen über den mlocati-Installer (kümmert sich um Build-Abhängigkeiten)
COPY --from=mlocati/php-extension-installer:latest /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions \
      pdo_mysql \
      intl \
      gd \
      zip \
      opcache \
      apcu \
      xmlreader \
      pcov \
      xdebug

COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer

RUN apk add --no-cache git unzip bash

COPY php.ini /usr/local/etc/php/conf.d/zz-singoldlive.ini

# Gleiche UID/GID wie auf dem Host, damit erzeugte Dateien dir gehören
ARG UID=1000
ARG GID=1000
RUN addgroup -g ${GID} app 2>/dev/null || true \
 && adduser -D -u ${UID} -G $(getent group ${GID} | cut -d: -f1) app 2>/dev/null || true \
 && sed -i "s/^user = .*/user = app/; s/^group = .*/group = $(getent group ${GID} | cut -d: -f1)/" /usr/local/etc/php-fpm.d/www.conf

USER ${UID}:${GID}
WORKDIR /app
