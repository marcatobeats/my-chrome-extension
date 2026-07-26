/**
 * Background overlay: local Opti title generation via the user's OpenAI key.
 * Uses the same prompt schema as afac9a16/f837e4ce.json (o3-mini).
 */
(function () {
  var STORAGE_KEY = '_overlay_openai_api_key';
  var MODEL = 'o3-mini-2025-01-31';
  var MSG_OPTIMIZE = '_overlay_optimize_title';
  var MSG_STATUS = '_overlay_openai_key_status';

  var PROMPT = {
    system_message:
      "You are a professional copywriter specializing in e-commerce optimization. Your task is to create a base title from the unfiltered title by using all applicable 'usable words' and correcting any inaccuracies (like incorrect set size). Ensure to exclude any 'negative keywords' that are not accurate or relevant. Then refine this base title into an optimized title by potentially adding relevant SEO keywords from the description to achieve a target length close to 80 characters, while maintaining the structural integrity of the original title.",
    function_schema: {
      name: 'construct_optimized_product_title',
      description:
        'Creates an optimized product title by first forming a base title using relevant words from the unfiltered title, ensuring all irrelevant words are excluded. The base title is then enhanced with additional relevant keywords derived from the product description to maximize relevance and SEO potential, ensuring the optimized title starts with the base title.',
      parameters: {
        type: 'object',
        properties: {
          unfiltered_title: { type: 'string' },
          brand: { type: 'string' },
          description: { type: 'string' },
          irrelevant_keywords_in_unfiltered_title: {
            type: 'array',
            items: { type: 'string' },
          },
          relevant_keywords: { type: 'array', items: { type: 'string' } },
          relevant_words_in_unfiltered_title: {
            type: 'array',
            items: { type: 'string' },
          },
          base_title: { type: 'string' },
          optimized_title: { type: 'string' },
          optimized_title_length: { type: 'integer' },
        },
        required: [
          'unfiltered_title',
          'brand',
          'description',
          'irrelevant_keywords_in_unfiltered_title',
          'relevant_keywords',
          'relevant_words_in_unfiltered_title',
          'base_title',
          'optimized_title',
          'optimized_title_length',
        ],
      },
    },
  };

  function getKey() {
    return new Promise(function (resolve) {
      chrome.storage.local.get(STORAGE_KEY, function (data) {
        resolve((data && data[STORAGE_KEY]) || '');
      });
    });
  }

  function buildUserInput(title, description) {
    var t = (title || '').trim();
    var d = (description || '').trim();
    return (
      'Unfiltered Title: ' +
      t +
      ' \n\n\n Description: ' +
      (d || t)
    );
  }

  function parseToolArgs(data) {
    try {
      var choice = data && data.choices && data.choices[0];
      var msg = choice && choice.message;
      var toolCalls = msg && msg.tool_calls;
      if (toolCalls && toolCalls[0] && toolCalls[0].function) {
        var args = toolCalls[0].function.arguments;
        if (typeof args === 'string') args = JSON.parse(args);
        return args;
      }
      // fallback: some models put JSON in content
      if (msg && typeof msg.content === 'string' && msg.content.indexOf('optimized_title') !== -1) {
        var m = msg.content.match(/\{[\s\S]*\}/);
        if (m) return JSON.parse(m[0]);
      }
    } catch (e) {}
    return null;
  }

  async function optimizeTitle(title, description) {
    var key = await getKey();
    if (!key) {
      return {
        ok: false,
        error: 'No OpenAI key saved. Open the extension popup and paste your key.',
      };
    }

    var body = {
      model: MODEL,
      messages: [
        { role: 'system', content: PROMPT.system_message },
        { role: 'user', content: buildUserInput(title, description) },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: PROMPT.function_schema.name,
            description: PROMPT.function_schema.description,
            parameters: PROMPT.function_schema.parameters,
          },
        },
      ],
      tool_choice: {
        type: 'function',
        function: { name: PROMPT.function_schema.name },
      },
    };

    var res;
    try {
      res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    } catch (e) {
      return { ok: false, error: 'Network error calling OpenAI: ' + (e && e.message) };
    }

    var rawText = await res.text();
    var data;
    try {
      data = JSON.parse(rawText);
    } catch (e) {
      return { ok: false, error: 'Bad OpenAI response', detail: rawText.slice(0, 300) };
    }

    if (!res.ok) {
      var errMsg =
        (data && data.error && data.error.message) ||
        'OpenAI HTTP ' + res.status;
      // Dated model id may be gone — retry once with o3-mini
      if (
        res.status === 404 ||
        /model/i.test(errMsg)
      ) {
        body.model = 'o3-mini';
        try {
          res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + key,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          });
          rawText = await res.text();
          data = JSON.parse(rawText);
          if (!res.ok) {
            return {
              ok: false,
              error: (data && data.error && data.error.message) || errMsg,
            };
          }
        } catch (e2) {
          return { ok: false, error: errMsg };
        }
      } else {
        return { ok: false, error: errMsg };
      }
    }

    var args = parseToolArgs(data);
    var optimized =
      (args && args.optimized_title) ||
      (args && args.base_title) ||
      '';
    if (!optimized) {
      return {
        ok: false,
        error: 'OpenAI returned no optimized_title',
        detail: data,
      };
    }

    return {
      ok: true,
      optimized_title: String(optimized).trim(),
      args: args,
      model: body.model,
    };
  }

  function extractTitleFromPayload(payload) {
    if (!payload || typeof payload !== 'object') {
      return { title: '', description: '' };
    }
    if (payload.title || payload.description) {
      return {
        title: payload.title || payload.unfiltered_title || '',
        description: payload.description || '',
      };
    }
    // f837e4ce-style: user_input string
    var ui = payload.user_input || '';
    if (typeof ui === 'string' && ui) {
      var titleMatch = ui.match(/Unfiltered Title:\s*([\s\S]*?)(?:\n\s*\n|Description:|$)/i);
      var descMatch = ui.match(/Description:\s*([\s\S]*)$/i);
      return {
        title: titleMatch ? titleMatch[1].trim() : ui.trim(),
        description: descMatch ? descMatch[1].trim() : '',
      };
    }
    return {
      title: payload.unfiltered_title || payload.productTitle || '',
      description: payload.description || payload.productDescription || '',
    };
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    var type = typeof msg === 'string' ? msg : msg && msg.type;

    if (type === MSG_STATUS) {
      getKey().then(function (key) {
        sendResponse({
          configured: !!key,
          masked: key
            ? key.slice(0, 7) + '…' + key.slice(-4)
            : '',
        });
      });
      return true;
    }

    if (type === MSG_OPTIMIZE) {
      var extracted = extractTitleFromPayload(msg.data || msg);
      optimizeTitle(extracted.title, extracted.description).then(function (result) {
        sendResponse(result);
      });
      return true;
    }

    return false;
  });

  // Expose for other bg overlays if needed
  globalThis.__overlayOptimizeTitle = optimizeTitle;
  globalThis.__overlayExtractTitleFromPayload = extractTitleFromPayload;
})();
