import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Hover tooltip (St has none): a label in uiGroup under the actor, hidden on leave/destroy
export const tip = (actor, text) => {
  let label = null;
  const hide = () => { label?.destroy(); label = null; };
  actor.connect('notify::hover', () => {
    if (!actor.hover) return hide();
    hide();
    label = new St.Label({ text, style_class: 'dash-label', style: 'font-size: 0.9em;' });
    Main.uiGroup.add_child(label);
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    label.set_position(Math.max(0, Math.round(x + (w - label.width) / 2)), Math.round(y + h + 4));
  });
  actor.connect('destroy', hide);
};
