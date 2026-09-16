// CloudFront viewer-request: map App Router paths to Next static-export HTML
// (out/shop.html, out/product/_.html, … — not …/index.html).
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  if (uri.indexOf('.') !== -1) {
    return request;
  }

  var cleaned = uri.replace(/\/$/, '') || '/';

  if (/^\/product\/[^/]+$/.test(cleaned)) {
    request.uri = '/product/_.html';
    return request;
  }
  if (/^\/a\/[^/]+\/[^/]+$/.test(cleaned)) {
    request.uri = '/a/_/_.html';
    return request;
  }
  if (/^\/c\/[^/]+$/.test(cleaned)) {
    request.uri = '/c/_.html';
    return request;
  }
  // Console collection editor (must be before /collections/:id below).
  if (/^\/collections\/[^/]+\/editor$/.test(cleaned)) {
    request.uri = '/collections/_/editor.html';
    return request;
  }
  if (/^\/collections\/[^/]+$/.test(cleaned)) {
    request.uri = '/collections/_.html';
    return request;
  }
  if (/^\/account\/orders\/[^/]+$/.test(cleaned)) {
    request.uri = '/account/orders/_.html';
    return request;
  }
  if (/^\/orders\/[^/]+$/.test(cleaned)) {
    request.uri = '/orders/_.html';
    return request;
  }
  // Console dynamic detail routes (static export placeholder `_`).
  if (/^\/markets\/[^/]+$/.test(cleaned)) {
    request.uri = '/markets/_.html';
    return request;
  }
  if (/^\/catalog\/[^/]+$/.test(cleaned)) {
    request.uri = '/catalog/_.html';
    return request;
  }
  if (/^\/experience\/customers\/[^/]+$/.test(cleaned)) {
    request.uri = '/experience/customers/_.html';
    return request;
  }

  if (cleaned === '/') {
    request.uri = '/index.html';
  } else {
    request.uri = cleaned + '.html';
  }
  return request;
}
