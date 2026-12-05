/**
 * Editor UI for "aw-oracle/report-slot": a text box that narrows a list of visible buttons, one per slot
 * (no dropdown). The front end is rendered by PHP (Report\SlotBlock). Data from window.AWORACLE_REPORT_SLOTS.
 */
(function (wp) {
  'use strict';
  var el = wp.element.createElement;
  var useState = wp.element.useState;
  var Button = wp.components.Button;
  var TextControl = wp.components.TextControl;
  var useBlockProps = wp.blockEditor.useBlockProps;
  var data = window.AWORACLE_REPORT_SLOTS || { slots: [], labels: {} };
  var L = data.labels || {};
  var slots = data.slots || [];

  function titleOf(key) {
    for (var i = 0; i < slots.length; i++) if (slots[i].key === key) return slots[i].title;
    return null;
  }

  wp.blocks.registerBlockType('aw-oracle/report-slot', {
    edit: function (props) {
      var slot = props.attributes.slot;
      var state = useState('');
      var q = state[0].trim().toLowerCase();
      var shown = slots.filter(function (s) {
        return !q || s.key.toLowerCase().indexOf(q) !== -1 || s.title.toLowerCase().indexOf(q) !== -1;
      });
      var title = slot ? titleOf(slot) : null;
      return el(
        'div',
        useBlockProps({ style: { border: '1px dashed currentColor', padding: '12px' } }),
        el('strong', null, L.title || 'Zi Wei report slot'),
        el('p', null, slot ? (L.chosen || '') + ' ' + (title || slot) + ' (' + slot + ')' : L.pick || ''),
        slot && title === null ? el('p', null, L.unknown || '') : null,
        el(TextControl, {
          label: L.filter || '',
          value: state[0],
          onChange: state[1],
          __nextHasNoMarginBottom: true
        }),
        el(
          'div',
          { style: { maxHeight: '240px', overflowY: 'auto', marginTop: '8px' } },
          shown.map(function (s) {
            return el(
              Button,
              {
                key: s.key,
                variant: s.key === slot ? 'primary' : 'secondary',
                isPressed: s.key === slot,
                onClick: function () {
                  props.setAttributes({ slot: s.key });
                },
                style: { marginRight: '6px', marginBottom: '6px' }
              },
              s.title
            );
          })
        ),
        slot ? el('p', { style: { opacity: 0.7 } }, L.preview || '') : null
      );
    },
    save: function () {
      return null; // server-rendered
    }
  });
})(window.wp);
