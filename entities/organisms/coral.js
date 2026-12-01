class CoralReef extends Decoration {
  preferredHabitat = true;

  static types = [{
    rows: [
      [['purple', '  Y|Y']],
      [['purple', ' Y\\|/Y'], ['teal', '   Y']],
      [['purple', '\\Y\\|/Y'], ['stone', '--'], ['teal', 'Y|Y'], ['stone', '--'], ['peach', 'oo']],
      [['purple', '  \\|/'], ['stone', '-'], ['orange', '\\Y/|'], ['stone', '--'], ['peach', 'oooo']],
      [['stone', '___'], ['purple', '|'], ['stone', '__'], ['orange', '\\|/|'], ['stone', '__'], ['peach', 'oooo'], ['stone', '_']],
    ],
  }, {
    rows: [
      [['rose', '          Y Y']],
      [['rose', '        Y\\|/Y']],
      [['sand', '   yYy'], ['rose', ' Y\\Y|/Y']],
      [['sand', ' y\\|/y'], ['rose', '  \\|/Y']],
      [['sand', '  \\|/'], ['pink', ' .ooo.'], ['rust', 'oo']],
      [['gold', ' *:~'], ['pink', ' (ooooo)'], ['rust', '::*']],
      [['slate', '._'], ['gold', '*'], ['slate', '~_'], ['mauve', 'oo'], ['slate', '~#~#_'], ['gold', '*'], ['slate', '_.']],
    ],
  }, {
    rows: [
      [['blue', '        Y Y Y']],
      [['amber', '   O'], ['blue', '  Y\\Y|/Y Y']],
      [['amber', ' O |O'], ['blue', ' Y\\Y|//Y']],
      [['amber', ' |O||'], ['stone', '--'], ['blue', '\\|/'], ['stone', '--'], ['yellow', '**']],
      [['amber', ' \\|U/'], ['stone', '-'], ['lilac', 'oooo'], ['stone', '-'], ['yellow', '****']],
      [['stone', '__#-#'], ['lilac', 'ooooo'], ['stone', '#-####_']],
    ],
  }, {
    supportsReefHovering: true,
    scale: 2,
    groupCapacity: 6,
    rows: [
      [['trunk', '       Y Y|Y Y']],
      [['trunk', '    Y\\Y\\Y\\|/Y/Y'], ['salmon', '    yYyY']],
      [['trunk', '  Y\\Y\\Y\\\\|//Y/Y'], ['salmon', '   y\\|/y']],
      [['trunk', '   \\Y\\\\\\|///Y'], ['gravel', '----'], ['shelf', '\\______/']],
      [['sage', ' y\\|/y'], ['gravel', '-'], ['trunk', '\\|/'], ['gravel', '--'], ['orchid', '.:*:'], ['gravel', '---'], ['shelf', '\\______/']],
      [['sage', ' \\|/'], ['gravel', '-'], ['tan', '.-~~~~-.'], ['gravel', '-'], ['sun', 'yYy'], ['gravel', '---'], ['shelf', '\\_______/']],
      [['sage', ' /|\\'], ['gravel', '-'], ['tan', '/~S~S~S~\\'], ['gravel', '-'], ['sun', '\\|/'], ['gravel', '--'], ['tangerine', 'o'], ['gravel', '-'], ['tangerine', 'O'], ['gravel', '-'], ['tangerine', 'o']],
      [['bedrock', '_.__\\_'], ['tan', 'S~S~S'], ['bedrock', '_/._'], ['sun', '|'], ['bedrock', '_.'], ['tangerine', '(u)u(u)'], ['bedrock', '__']],
    ],
  }, {
    supportsReefHovering: true,
    scale: 2,
    groupCapacity: 6,
    rows: [
      [['periwinkle', '          Y Y|Y Y']],
      [['periwinkle', '      Y\\Y\\Y\\|/Y/Y'], ['olive', '   yYyYy']],
      [['periwinkle', '    Y\\Y\\Y\\\\|//Y/Y'], ['olive', '  yYyYyYy']],
      [['periwinkle', '     \\Y\\\\\\|///Y'], ['olive', '  y\\Y|Y/Yy']],
      [['linen', '  .-~~~~~~~~~~-.'], ['flint', '--'], ['olive', '\\Y|/'], ['steelBlue', 'Y'], ['flint', '--'], ['steelBlue', 'Y Y']],
      [['linen', ' /~_~_~_~_~_~_~\\'], ['flint', '--'], ['olive', '\\|/'], ['flint', '--'], ['steelBlue', 'Y\\|/Y']],
      [['linen', ' \\_____________/'], ['flint', '--'], ['apricot', 'iY|Y'], ['steelBlue', 'i'], ['flint', '--'], ['steelBlue', '\\|/']],
      [['khaki', '  #'], ['flint', '--'], ['khaki', '\\|/'], ['flint', '--'], ['heather', ':'], ['shale', '#'], ['heather', ':'], ['flint', '--'], ['apricot', 'i\\Y|Y/i'], ['flint', '--'], ['shale', '#|#']],
      [['heather', ' *:'], ['flint', '--'], ['shale', '#|'], ['flint', '--'], ['beige', 'oOo'], ['flint', '--'], ['shale', '\\'], ['apricot', 'Y\\Y|/Y/'], ['flint', '--'], ['heather', ':*:'], ['shale', '#']],
      [['shale', '_#_#_#_'], ['flint', '-'], ['beige', 'oOoOo'], ['flint', '-'], ['shale', '_'], ['apricot', '_\\|/__#_'], ['shale', '#_#_']],
    ],
  }, {
    supportsReefHovering: true,
    scale: Math.SQRT2,
    groupCapacity: 4,
    rows: [
      [['sandstone', '    _/~~~\\_     Y Y']],
      [['sandstone', ' _/~~\\___/~~\\_ Y\\|/Y']],
      [['sandstone', ' \\___/\\_____/  \\|/'], ['raspberry', '  yYyYy']],
      [['ash', '  yYy'], ['lavender', '  Y\\Y|/Y'], ['granite', '--'], ['raspberry', 'Y\\Y|/Y yY']],
      [['wisteria', ' y\\|/Y'], ['granite', '-'], ['lavender', '\\Y|/Y'], ['granite', '-'], ['honey', 'yYy'], ['granite', '-'], ['raspberry', '\\Y|/Y/Y']],
      [['lavender', ' :\\|/'], ['granite', '--'], ['lavender', '\\|/'], ['granite', '-'], ['honey', 'Y\\Y|/Y'], ['granite', '-'], ['raspberry', '\\|/yy']],
      [['heather', ' *:'], ['granite', '--'], ['honey', 'oOo'], ['granite', '--'], ['honey', '\\Y|/Y'], ['granite', '-'], ['cream', '/\\/\\/\\'], ['granite', '--'], ['dustyPink', ':oo']],
      [['plumGray', '__##__*___'], ['honey', '\\|/'], ['plumGray', '___'], ['cream', '\\~~~~/'], ['plumGray', '__#_##']],
    ],
  }];

  static colors = {
    periwinkle: '#9a9dd0', olive: '#b8b473', apricot: '#f19b67', shale: '#849296',
    linen: '#d2cca6', flint: '#767980', beige: '#c5b89e', steelBlue: '#8899b6',
    heather: '#ad96b7', khaki: '#b4ad8e', raspberry: '#cc6d80', sandstone: '#ceae8b',
    honey: '#e3c372', lavender: '#b8a1e3', plumGray: '#80758c', cream: '#d6c9ae',
    granite: '#787b84', wisteria: '#a49abf', ash: '#928c9a', dustyPink: '#b385af',
    purple: '#ae7acf', teal: '#699a9e', orange: '#f09962', stone: '#81838b', peach: '#dbb4a2',
    rose: '#c56480', sand: '#c0a288', pink: '#d79acb', rust: '#b17c72',
    gold: '#cbbd7f', slate: '#869ba6', mauve: '#ae8eb5',
    trunk: '#cfad84', tan: '#c09c7e', shelf: '#c1a580', tangerine: '#db935e', salmon: '#d97e7c',
    gravel: '#77757f', sage: '#94aa7d', sun: '#e2c46f', bedrock: '#837c8c', orchid: '#a785b2',
    blue: '#7099b4', amber: '#d49762', lilac: '#b98cc9', yellow: '#c2bb71',
  };

  static draw(el, type) {
    for (const [index, row] of type.rows.entries()) {
      if (index) el.append('\n');
      const shade = Math.round(48 * index / Math.max(1, type.rows.length - 1));
      for (const [color, text] of row) {
        const span = document.createElement('span');
        span.style.color = `color-mix(in srgb, ${CoralReef.colors[color]}, #205468 ${shade}%)`;
        span.textContent = text;
        el.append(span);
      }
    }
  }

  constructor(type) {
    super(8 + Math.random() * 84, 'coral-reef');
    this.el.style.setProperty('--reef-facing', Math.random() < 0.5 ? -1 : 1);
    this.supportsReefHovering = type.supportsReefHovering === true;
    this.groupCapacity = type.groupCapacity ?? 3;
    this.el.style.setProperty('--reef-scale', type.scale ?? 1);
    const art = document.createElement('span');
    const columns = Math.max(...type.rows.map(row => row.reduce((n, [, text]) => n + text.length, 0)));
    // Fit each ASCII grid into the original reef's 17-column, 5-line footprint.
    art.style.transform = 'scale(' + 17 / columns + ', ' + 5 / type.rows.length + ')';
    CoralReef.draw(art, type);
    this.el.append(art);
  }
}
