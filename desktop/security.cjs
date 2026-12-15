'use strict';

function isSafeExternalUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && Boolean(url.hostname)
      && !url.username
      && !url.password;
  } catch {
    return false;
  }
}

module.exports = { isSafeExternalUrl };
