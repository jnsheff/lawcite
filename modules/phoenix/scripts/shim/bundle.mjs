// The classes from the script that ships (content/citation-phoenix.js, written by build.py), so the tests
// exercise that file rather than lib/. The script itself exposes only main.mjs's exports; add the rest here.
const source = read('content/citation-phoenix.js')   // tests run from modules/phoenix;
const end = /\nreturn \{ [^}]* \};\n\}\)\(\);\s*$/;
if (!end.test(source)) throw new Error('unexpected end of content/citation-phoenix.js');
const classes = ['AbbrevService', 'Jurisdiction', 'ModuleLoader', 'Patcher', 'PrefsUI'];
export const { AbbrevService, Jurisdiction, ModuleLoader, Patcher, PrefsUI } =
  (0, eval)(source.replace(end, `\nreturn { ${classes.join(', ')} };\n})();`) + '\nCitationPhoenix;');
