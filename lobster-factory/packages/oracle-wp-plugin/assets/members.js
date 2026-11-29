/**
 * [aw_oracle_me] / [aw_oracle_my_charts] / [aw_oracle_persons] / [aw_oracle_my_readings]: list, add, edit and delete
 * the member's entries through
 * REST aworacle/v1 (cookie + X-WP-Nonce). Every piece of member data is written with textContent / value,
 * never as HTML. Choices are visible radios and checkboxes (no dropdowns).
 * "My birth data" (REST me) is one of the member's charts marked as their own: on top of the charts list, or alone
 * ([aw_oracle_me]); it can subscribe the daily letter in one click.
 * "My readings" (REST readings, card P10): below "my birth data" on the charts page, or alone
 * ([aw_oracle_my_readings]); list (tool, date, first two lines), read in full (assets/reading-text.js lays it out
 * with the engine's rules, as text nodes), delete.
 * Config: window.AWORACLE_MEMBERS = { root, nonce, daily, locale, turnstile, action, labels, tools }.
 */
(function () {
  'use strict';
  var cfg = window.AWORACLE_MEMBERS;
  if (!cfg || !cfg.root) return;
  var L = cfg.labels || {};
  var uid = 0;

  function el(tag, props, children) {
    var node = document.createElement(tag);
    if (props) {
      for (var k in props) {
        if (!Object.prototype.hasOwnProperty.call(props, k)) continue;
        if (k === 'text') node.textContent = props[k];
        else if (k === 'className') node.className = props[k];
        else if (k === 'on') node.addEventListener('click', props[k]);
        else node.setAttribute(k, props[k]);
      }
    }
    (children || []).forEach(function (c) {
      if (c) node.appendChild(c);
    });
    return node;
  }

  function api(method, path, body) {
    var init = {
      method: method,
      credentials: 'same-origin',
      headers: { 'X-WP-Nonce': cfg.nonce, Accept: 'application/json' }
    };
    if (body) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    return fetch(cfg.root + path, init).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (json) {
          return { ok: res.ok, status: res.status, json: json };
        });
    });
  }

  function birthText(b) {
    if (!b) return '';
    function two(n) {
      return (n < 10 ? '0' : '') + n;
    }
    var cal = b.calendar === 'lunar' ? L.lunar + (b.isLeapMonth ? ' ' + L.leap : '') : L.solar;
    var place = b.place && b.place.label ? ' · ' + b.place.label : '';
    return cal + ' ' + b.year + '-' + two(b.month) + '-' + two(b.day) + ' ' + two(b.hour) + ':' + two(b.minute) + ' · ' + (b.gender === '男' ? L.male : L.female) + place;
  }

  function radios(name, current, choices) {
    var wrap = el('span', { className: 'aworacle-choices' });
    choices.forEach(function (c) {
      var input = el('input', { type: 'radio', name: name, value: c[0] });
      input.checked = current === c[0];
      wrap.appendChild(el('label', null, [input, document.createTextNode(' ' + c[1] + ' ')]));
    });
    return wrap;
  }

  function field(label, control, key) {
    return el('p', { className: 'aworacle-field', 'data-field': key }, [el('label', null, [el('span', { text: label + ' ' }), control])]);
  }

  function num(value, min, max, size, label) {
    var input = el('input', { type: 'number', min: String(min), max: String(max), step: 'any', size: String(size || 4), 'aria-label': label });
    if (value !== undefined && value !== null) input.value = String(value);
    return input;
  }

  function dateText(utc) {
    // created_at is UTC "YYYY-MM-DD HH:MM:SS"; shown as the visitor's local date and time.
    var d = new Date(String(utc).replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return String(utc);
    try {
      return new Intl.DateTimeFormat(cfg.locale || undefined, { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) {
      return d.toLocaleString();
    }
  }

  function toolName(slug) {
    var names = cfg.tools || {};
    return Object.prototype.hasOwnProperty.call(names, slug) ? names[slug] : String(slug || '');
  }

  // "My readings": its own state, so the charts page can re-render around it without losing what is open.
  function mountReadings(box) {
    var state = { items: [], open: null, text: '', error: '' };

    function button(text, onClick) {
      return el('button', { type: 'button', className: 'button wp-element-button', text: text, on: onClick });
    }

    function render() {
      box.textContent = '';
      box.appendChild(el('h3', { text: L.readings }));
      box.appendChild(el('p', { className: 'aworacle-note', text: L.readingsNote }));
      if (state.error) box.appendChild(el('p', { className: 'aworacle-error', role: 'alert', text: state.error }));
      if (!state.items.length && !state.error) box.appendChild(el('p', { text: L.readingsNone }));
      var list = el('ul', { className: 'aworacle-list aworacle-readings' });
      state.items.forEach(function (item) {
        var row = el('li', { 'data-reading': String(item.id) });
        if (item.locked) {
          row.appendChild(el('span', { text: L.lockedReading + ' ' }));
        } else {
          var head = el('p', null, [el('strong', { text: toolName(item.tool) }), el('span', { text: ' · ' + dateText(item.created_at) + (item.tier === 'deep' ? ' · ' + L.paid : '') })]);
          row.appendChild(head);
          // First two lines, as plain text (line break kept by white-space).
          row.appendChild(el('p', { className: 'aworacle-reading-preview', style: 'white-space:pre-line', text: item.preview || '' }));
        }
        var actions = el('p');
        if (!item.locked) {
          actions.appendChild(
            button(state.open === item.id ? L.close : L.open, function () {
              toggle(item.id);
            })
          );
          actions.appendChild(document.createTextNode(' '));
        }
        actions.appendChild(
          button(L['delete'], function () {
            remove(item.id);
          })
        );
        row.appendChild(actions);
        if (state.open === item.id && state.text) row.appendChild(window.awOracleReadingText(state.text));
        list.appendChild(row);
      });
      if (state.items.length) box.appendChild(list);
    }

    function toggle(id) {
      if (state.open === id) {
        state.open = null;
        state.text = '';
        render();
        return;
      }
      api('GET', 'readings/' + id).then(function (r) {
        if (r.ok && r.json && typeof r.json.text === 'string') {
          state.open = id;
          state.text = r.json.text;
          state.error = '';
        } else {
          state.error = (r.json && r.json.message) || L.error;
        }
        render();
      }, fail);
    }

    function remove(id) {
      if (!window.confirm(L.confirmReading)) return;
      api('DELETE', 'readings/' + id).then(function (r) {
        state.error = r.ok ? '' : (r.json && r.json.message) || L.error;
        if (state.open === id) {
          state.open = null;
          state.text = '';
        }
        load();
      }, fail);
    }

    function fail() {
      state.error = L.error;
      render();
    }

    function load() {
      api('GET', 'readings').then(function (r) {
        state.items = r.ok ? (r.json && r.json.items) || [] : [];
        if (!r.ok) state.error = (r.json && r.json.message) || L.error;
        render();
      }, fail);
    }

    load();
    return box;
  }

  function mount(box) {
    var kind = box.getAttribute('data-aworacle-kind');
    if (kind === 'readings') {
      mountReadings(box);
      return;
    }
    var withMe = kind === 'me' || kind === 'charts';
    var listKind = kind === 'persons' ? 'persons' : 'charts';
    var state = { items: [], editing: null, error: '', me: null, email: '', notice: '' };
    var group = 'aworacle-' + kind + '-' + ++uid;
    // The charts page: my birth data → my readings → my charts.
    var readingsBox = kind === 'charts' ? mountReadings(el('div', { className: 'aworacle-members-readings' })) : null;

    function button(text, onClick, type) {
      return el('button', { type: type || 'button', className: 'button wp-element-button', text: text, on: onClick });
    }

    function edit(item) {
      state.editing = item;
      state.error = '';
      state.notice = '';
      render();
    }

    function mark(id) {
      return api('PUT', 'me', { id: id }).then(function (r) {
        state.error = r.ok ? '' : (r.json && r.json.message) || L.error;
        load();
      }, fail);
    }

    function remove(id) {
      if (!window.confirm(L.confirm)) return;
      api('DELETE', 'charts/' + id).then(function (r) {
        state.error = r.ok ? '' : (r.json && r.json.message) || L.error;
        load();
      }, fail);
    }

    // "My birth data": shown first; filled in once, or picked from the charts already saved.
    function meSection() {
      var section = el('div', { className: 'aworacle-me' }, [el('h3', { text: L.me }), el('p', { className: 'aworacle-note', text: L.meNote })]);
      if (state.me) {
        section.appendChild(el('p', null, [el('strong', { text: state.me.name }), el('span', { text: ' — ' + birthText(state.me.birth) })]));
        section.appendChild(
          el('p', null, [
            button(L.edit, function () {
              edit({ id: state.me.id, name: state.me.name, birth: state.me.birth, mine: true });
            }),
            document.createTextNode(' '),
            button(L['delete'], function () {
              remove(state.me.id);
            })
          ])
        );
        if (cfg.daily) section.appendChild(subscribeBlock());
        return section;
      }
      section.appendChild(el('p', { text: L.meNone }));
      section.appendChild(
        el('p', null, [
          button(L.meNew, function () {
            edit({ id: 0, name: L.meName, birth: null, mine: true });
          })
        ])
      );
      var saved = state.items.filter(function (item) {
        return !item.locked;
      });
      if (saved.length) {
        var picks = el('p', null, [el('span', { text: L.mePick + ' ' })]);
        saved.forEach(function (item) {
          picks.appendChild(
            button(item.name, function () {
              mark(item.id);
            })
          );
          picks.appendChild(document.createTextNode(' '));
        });
        section.appendChild(picks);
      }
      return section;
    }

    function subscribeBlock() {
      var block = el('div', { className: 'aworacle-me-daily' });
      var msg = el('p', { role: 'alert', text: state.notice });
      var slot = el('div', { className: 'aworacle-turnstile' });
      var widget = null;
      var go = button(L.subscribe, function () {
        var token = widget !== null ? window.turnstile.getResponse(widget) || '' : '';
        if (cfg.turnstile && !token) {
          msg.textContent = L.captcha;
          return;
        }
        go.disabled = true;
        msg.textContent = '';
        function done(text) {
          go.disabled = false;
          state.notice = text;
          msg.textContent = text;
          if (widget !== null) window.turnstile.reset(widget);
        }
        api('POST', 'me/subscribe', { tz: guessZone(), locale: cfg.locale, turnstile: token }).then(
          function (r) {
            done((r.json && r.json.message) || L.error);
          },
          function () {
            done(L.error);
          }
        );
      });
      block.appendChild(el('p', { text: String(L.subscribeTo || '').replace('%s', state.email) }));
      block.appendChild(slot);
      block.appendChild(el('p', null, [go]));
      block.appendChild(msg);
      if (cfg.turnstile && window.turnstile) {
        // Rendered once the block is in the page.
        setTimeout(function () {
          widget = window.turnstile.render(slot, { sitekey: cfg.turnstile, action: cfg.action });
        }, 0);
      }
      return block;
    }

    function render() {
      box.textContent = '';
      if (withMe && !state.editing) box.appendChild(meSection());
      if (readingsBox && !state.editing) box.appendChild(readingsBox);
      if (kind === 'me') {
        if (state.error) box.appendChild(el('p', { className: 'aworacle-error', role: 'alert', text: state.error }));
        if (state.editing) box.appendChild(form(state.editing));
        return;
      }
      box.appendChild(el('h3', { text: kind === 'persons' ? L.persons : L.otherCharts }));
      if (kind === 'persons') box.appendChild(el('p', { className: 'aworacle-note', text: L.personsNote }));
      if (state.error) box.appendChild(el('p', { className: 'aworacle-error', role: 'alert', text: state.error }));
      if (state.editing) {
        box.appendChild(form(state.editing));
        return;
      }
      var items = state.items.filter(function (item) {
        return !(state.me && item.id === state.me.id);
      });
      if (!items.length) box.appendChild(el('p', { text: L.empty }));
      var list = el('ul', { className: 'aworacle-list' });
      items.forEach(function (item) {
        var row = el('li');
        if (item.locked) {
          row.appendChild(el('span', { text: L.locked + ' ' }));
        } else {
          row.appendChild(el('strong', { text: item.name }));
          row.appendChild(el('span', { text: ' — ' + birthText(item.birth) + ' ' }));
          row.appendChild(
            el('button', {
              type: 'button',
              className: 'button wp-element-button',
              text: L.edit,
              on: function () {
                state.editing = item;
                state.error = '';
                render();
              }
            })
          );
        }
        row.appendChild(
          el('button', {
            type: 'button',
            className: 'button wp-element-button',
            text: L['delete'],
            on: function () {
              if (!window.confirm(L.confirm)) return;
              api('DELETE', listKind + '/' + item.id).then(function (r) {
                state.error = r.ok ? '' : (r.json && r.json.message) || L.error;
                load();
              }, fail);
            }
          })
        );
        list.appendChild(row);
      });
      box.appendChild(list);
      box.appendChild(
        el('button', {
          type: 'button',
          className: 'button wp-element-button',
          text: L.add,
          on: function () {
            state.editing = { id: 0, name: '', birth: null };
            state.error = '';
            render();
          }
        })
      );
    }

    function form(item) {
      var b = item.birth || {
        calendar: 'solar',
        gender: '男',
        dayDivide: 'current',
        trueSolar: false,
        isLeapMonth: false
      };
      var place = window.awOraclePlace(b.place);
      var c = {
        name: el('input', { type: 'text', maxlength: '100' }),
        year: num(b.year, 1800, 2200, 6, L.year),
        month: num(b.month, 1, 12, 4, L.month),
        day: num(b.day, 1, 31, 4, L.day),
        hour: num(b.hour, 0, 23, 4, L.hour),
        minute: num(b.minute, 0, 59, 4, L.minute),
        leap: el('input', { type: 'checkbox' }),
        trueSolar: el('input', { type: 'checkbox' })
      };
      c.name.value = item.name || '';
      c.leap.checked = !!b.isLeapMonth;
      c.trueSolar.checked = !!b.trueSolar;
      var cal = radios(group + '-cal', b.calendar, [['solar', L.solar], ['lunar', L.lunar]]);
      var gender = radios(group + '-gender', b.gender, [['男', L.male], ['女', L.female]]);
      var divide = radios(group + '-divide', b.dayDivide || 'current', [['current', L.sameDay], ['forward', L.nextDay]]);

      function picked(wrap) {
        var on = wrap.querySelector('input:checked');
        return on ? on.value : '';
      }
      function int(input) {
        return input.value === '' ? null : Number(input.value);
      }

      var f = el('form', { className: 'aworacle-form', novalidate: 'novalidate' }, [
        field(L.name, c.name, 'name'),
        field(L.calendar, cal, 'birth.calendar'),
        field(L.leap, c.leap, 'birth.isLeapMonth'),
        el('p', { className: 'aworacle-field', 'data-field': 'birth.year birth.month birth.day' }, [el('span', { text: L.date + ' ' }), c.year, c.month, c.day]),
        el('p', { className: 'aworacle-field', 'data-field': 'birth.hour birth.minute' }, [el('span', { text: L.time + ' ' }), c.hour, c.minute]),
        field(L.gender, gender, 'birth.gender'),
        el('div', { className: 'aworacle-field', 'data-field': 'birth.place birth.place.label birth.place.lat birth.place.lon birth.place.zone' }, [el('span', { text: L.place + ' ' }), place.node]),
        field(L.trueSolar, c.trueSolar, 'birth.trueSolar'),
        field(L.dayDivide, divide, 'birth.dayDivide'),
        el('p', null, [
          el('button', { type: 'submit', className: 'button wp-element-button', text: L.save }),
          document.createTextNode(' '),
          el('button', {
            type: 'button',
            className: 'button wp-element-button',
            text: L.cancel,
            on: function () {
              state.editing = null;
              state.error = '';
              render();
            }
          })
        ])
      ]);

      f.addEventListener('submit', function (event) {
        event.preventDefault();
        var body = {
          name: c.name.value,
          birth: {
            calendar: picked(cal),
            year: int(c.year),
            month: int(c.month),
            day: int(c.day),
            hour: int(c.hour),
            minute: int(c.minute),
            isLeapMonth: c.leap.checked,
            gender: picked(gender),
            place: place.value(),
            trueSolar: c.trueSolar.checked,
            dayDivide: picked(divide)
          }
        };
        var req = item.id ? api('PUT', listKind + '/' + item.id, body) : api('POST', listKind, body);
        req.then(function (r) {
          if (r.ok) {
            state.editing = null;
            state.error = '';
            // A new entry filled in as "my birth data" is marked as such.
            if (item.mine && !item.id) mark(r.json.id);
            else load();
            return;
          }
          var bad = (r.json && r.json.data && r.json.data.fields) || [];
          var marks = f.querySelectorAll('[data-field]');
          for (var i = 0; i < marks.length; i++) {
            var keys = marks[i].getAttribute('data-field').split(' ');
            var hit = keys.some(function (k) {
              return bad.indexOf(k) !== -1;
            });
            marks[i].classList.toggle('aworacle-invalid', hit);
            marks[i].style.outline = hit ? '2px solid currentColor' : '';
          }
          var msg = r.status === 400 ? L.invalid : (r.json && r.json.message) || L.error;
          var shown = f.querySelector('.aworacle-error');
          if (!shown) {
            shown = el('p', { className: 'aworacle-error', role: 'alert' });
            f.insertBefore(shown, f.firstChild);
          }
          shown.textContent = msg;
        }, function () {
          var shown = f.querySelector('.aworacle-error');
          if (!shown) {
            shown = el('p', { className: 'aworacle-error', role: 'alert' });
            f.insertBefore(shown, f.firstChild);
          }
          shown.textContent = L.error;
        });
      });
      return f;
    }

    function guessZone() {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch (e) {
        return '';
      }
    }

    function fail() {
      state.error = L.error;
      render();
    }

    function load() {
      var me = withMe ? api('GET', 'me') : Promise.resolve(null);
      Promise.all([api('GET', listKind), me]).then(function (all) {
        var r = all[0];
        if (!r.ok) {
          state.error = (r.json && r.json.message) || L.error;
          state.items = [];
        } else {
          state.items = (r.json && r.json.items) || [];
        }
        state.me = (all[1] && all[1].ok && all[1].json.item) || null;
        state.email = (all[1] && all[1].ok && all[1].json.email) || '';
        render();
      }, fail);
    }

    load();
  }

  function init() {
    var boxes = document.querySelectorAll('.aworacle-members[data-aworacle-kind]');
    for (var i = 0; i < boxes.length; i++) mount(boxes[i]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
