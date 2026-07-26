/**
 * Content overlay: route Opti title backend calls through our local OpenAI path.
 * Intercepts vendor fetches to EcomSniper Cloud Run title endpoints.
 */
(function () {
  if (globalThis.__overlay_opti_title_hooked) return;
  globalThis.__overlay_opti_title_hooked = true;

  var MSG_OPTIMIZE = '_overlay_optimize_title';
  var TARGETS = [
    'suggestoptimizedtitles-djybcnnsgq-uc.a.run.app',
    'openai-function-call-djybcnnsgq-uc.a.run.app',
    'us-central1-ecomsniper-cb046.cloudfunctions.net/structured_output',
  ];

  function isTitleEndpoint(url) {
    var u = String(url || '');
    for (var i = 0; i < TARGETS.length; i++) {
      if (u.indexOf(TARGETS[i]) !== -1) return true;
    }
    return false;
  }

  function looksLikeTitleJob(bodyText) {
    if (!bodyText) return true; // suggestoptimizedtitles often posts title payloads
    try {
      var j = typeof bodyText === 'string' ? JSON.parse(bodyText) : bodyText;
      var blob = JSON.stringify(j).toLowerCase();
      if (blob.indexOf('construct_optimized_product_title') !== -1) return true;
      if (blob.indexOf('optimized_title') !== -1) return true;
      if (blob.indexOf('unfiltered') !== -1) return true;
      if (blob.indexOf('user_input') !== -1) return true;
      if (j.title || j.productTitle || j.unfiltered_title) return true;
      // description helpers use same openai-function-call host — skip those
      if (blob.indexOf('optimized_description') !== -1) return false;
      if (blob.indexOf('description_generator') !== -1) return false;
      if (blob.indexOf('keyword_description') !== -1) return false;
      return true;
    } catch (e) {
      return true;
    }
  }

  function parseBody(init, input) {
    try {
      if (init && init.body) {
        if (typeof init.body === 'string') return JSON.parse(init.body);
        return init.body;
      }
    } catch (e) {}
    return {};
  }

  function buildVendorShapedResponse(result) {
    var title = (result && result.optimized_title) || '';
    var args = (result && result.args) || { optimized_title: title };
    // Vendor code paths vary: object, or JSON string with optimized_title / output
    var obj = Object.assign({}, args, {
      optimized_title: title,
      output: title,
      winning_title: title,
      filteredTitle: title,
      title: title,
    });
    return obj;
  }

  function jsonResponse(obj, doubleEncode) {
    var text = JSON.stringify(obj);
    if (doubleEncode) text = JSON.stringify(text);
    return new Response(text, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function optimizeViaBg(payload) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage(
          { type: MSG_OPTIMIZE, data: payload },
          function (res) {
            if (chrome.runtime.lastError) {
              resolve({
                ok: false,
                error: chrome.runtime.lastError.message,
              });
              return;
            }
            resolve(res || { ok: false, error: 'No response from overlay' });
          }
        );
      } catch (e) {
        resolve({ ok: false, error: String(e && e.message) });
      }
    });
  }

  var originalFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = function (input, init) {
    var url =
      typeof input === 'string'
        ? input
        : input && input.url
          ? input.url
          : String(input);

    if (!isTitleEndpoint(url)) {
      return originalFetch(input, init);
    }

    var bodyText = init && init.body;
    if (typeof bodyText !== 'string' && bodyText != null) {
      try {
        bodyText = JSON.stringify(bodyText);
      } catch (e) {
        bodyText = '';
      }
    }

    if (!looksLikeTitleJob(bodyText)) {
      return originalFetch(input, init);
    }

    var payload = parseBody(init, input);
    return optimizeViaBg(payload).then(function (result) {
      if (!result || !result.ok) {
        console.warn('[overlay opti]', result && result.error);
        // Pass through to original so behavior isn't worse than stock on hard fail
        // except when no key — still return a clear error object vendor may surface
        if (result && result.error && /No OpenAI key/i.test(result.error)) {
          return jsonResponse({
            error: result.error,
            optimized_title: '',
            output: '',
          });
        }
        return originalFetch(input, init);
      }

      var shaped = buildVendorShapedResponse(result);
      // Their openai-function-call path sometimes JSON.parse()'s the response twice
      var double =
        url.indexOf('openai-function-call') !== -1 ||
        url.indexOf('structured_output') !== -1;
      return jsonResponse(shaped, double);
    });
  };
})();
