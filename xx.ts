// github edit  : https://github.com/stopsopa/xx/edit/main/templates/xx.ts

// in order to run any xx command with custom export env var:
// (shopt -s expand_aliases; export ENVFILE=.env.ci; xx "docker up")

// 🚀 -
// ✅ -
// ⚙️  -
// 🗑️  -
// 🛑 -
// to call other xx commands from inside any xx command use:
//    shopt -s expand_aliases && source ~/.bashrc
// after that just do:
//   xx <command_name>
const S = "\\";
const GRAY = "\x1b[38;5;244m",
  BLACK = "\x1b[30m",
  RED = "\x1b[31m",
  GREEN = "\x1b[32m",
  YELLOW = "\x1b[33m",
  BLUE = "\x1b[34m",
  MAGENTA = "\x1b[35m",
  CYAN = "\x1b[36m",
  WHITE = "\x1b[37m",
  BOLD = "\x1b[1m",
  REVERSE = "\x1b[7m",
  RESET = "\x1b[0m";

const enter = `printf '\n${GREEN}Press Enter to continue (any other key exits)...${RESET}\n';old=$(stty -g);stty -icanon -echo
IFS= read -r -n1 k 2>/dev/null||IFS= read -r k;stty "$old"
[ -n "$k" ]&&exit 0;`;

const esc = `printf '\n${GREEN}Press any key to continue (Esc to exit)...${RESET}\n';old=$(stty -g);stty -icanon -echo
IFS= read -r -n1 k 2>/dev/null||IFS= read -r k;stty "$old"
[ "$k" = "$(printf '\\033')" ]&&exit 0;`;

type Command = {
  // required. Shell script, written to xx_generated.sh and executed with /bin/bash
  command: string;
  // default: name of the command. Shown under the menu for the selected row
  description?: string;
  // default: false = run straight away
  // true = ask "Run command?" first (XX_CONFIRM=false skips the question)
  confirm?: boolean;
  // default: false = executed with /bin/bash as a separate process
  // true = sourced in the current shell (cd, export, source venv/bin/activate stay after it ends)
  source?: boolean;
  // default: 0. Lower goes first: negative = top, positive = bottom
  // commands with the same order stay in the order of this file
  order?: number;
};

type Commands = Record<string, Command>;

type Ctx = {
  // arguments given after the name of the command: xx <name> [args]
  args: string[];
  // directory xx was called in. The script of the command is executed there,
  // also when this file lives somewhere else (xx --config <path>, XX_CONFIG)
  cwd: string;
  // absolute path of this file
  configPath: string;
  // absolute path of the directory of this file, to reach files living next to it:
  //   command: `/bin/bash "${ctx.configDir}/xx/tool.sh" "\${@}"`
  configDir: string;
};

export default (setup: Commands, ctx: Ctx): Commands => {
  return {
    help: {
      command: `
set -e  
export NODE_OPTIONS=""
        
cat <<EEE

  🐙 GitHub: $(git ls-remote --get-url origin | awk '{\$1=\$1};1' | tr -d '\\n' | sed -E 's/git@github\\.com:([^/]+)\\/(.+)\\.git/https:\\/\\/github.com\\/\\1\\/\\2/g')

  https://developer.chrome.com/docs/webstore/publish
      login with s**************i@gmail.com

  Page of the chrome plugin: 
      https://chromewebstore.google.com/detail/os-browser-bridge/ikffjcgfopoidoleokbhdfeinlghekpg

  Local server (HOST and PORT from .env):
      🌎 $(. ./.env && echo "http://\${HOST}:\${PORT}")

  Server URL for the extension (paste it in the url field of the popup of the extension):
      🔌 $(. ./.env && if [[ "\${HOST}" == "0.0.0.0" ]]; then echo "ws://localhost:\${PORT}"; else echo "ws://\${HOST}:\${PORT}"; fi)

EEE

      `,
      description: "Status of all things",
      source: true,
      confirm: false,
    },
    [`type`]: {
      command: `
cat <<EEE

NODE_OPTIONS= pnpm type

EEE

NODE_OPTIONS= pnpm type
`,
      description: `swap and yarn`,
      confirm: false,
    },
    [`zip`]: {
      command: `
set -e
/bin/bash zip.sh
`,
      description: `swap and yarn`,
      confirm: false,
    },
    [`server_manual`]: {
      command: `
cat <<EEE

SOCKET=1 node --watch --env-file=.env server/index.js --flag=osbridgeserver

node --watch --env-file=.env server/index.js --flag=osbridgeserver

# WARNING:
# New way to run and stop server is to relay on start.sh, stop.sh and status.sh
# stick to these
# WARNING:

# to test
ps aux | grep osbridgeserver | grep -v grep
env \$(cat .env | xargs) sh -c 'curl "http://\${HOST}:\${PORT}/allTabs" | jq'

EEE
`,
      description: `swap and yarn`,
      confirm: false,
    },
    [`start`]: {
      command: `
cat <<EEE

SOCKET=1 node --watch --env-file=.env server/index.js --flag=osbridgeserver | tee logs/stdout.log
  # to run in watch mode

NODE_OPTIONS= /bin/bash start.sh
  # to run in background

EEE
`,
      description: "start server",
      confirm: false,
    },
    [`stop`]: {
      command: `
/bin/bash stop.sh
`,
      description: "stop server",
      confirm: false,
    },

    [`status`]: {
      command: `
/bin/bash status.sh
`,
      description: "status server",
      confirm: false,
    },
    [`envprocessor`]: {
      command: `
cat <<EEE

Run from root directory of the project:

node --env-file=".env" node_modules/.bin/envprocessor --mask "^(PORT|HOST)" --verbose --debug server/public/preprocessed.js

cp node_modules/envprocessor/dist/esm/env.js server/public/

EEE
`,
      description: `swap and yarn`,
      confirm: false,
    },
    [`automate_mot`]: {
      command: `

mkdir -p var/mot

cat <<EEE

first run:

  ${YELLOW}node id.ts${RESET}

  then open ${GREEN}https://stopsopa.github.io/pages/services/browser_automation.html${RESET}

and open in browser the tab you want to be used with this script
copy that tab id and use it with this 
${YELLOW}
export BROWSER_TAB=""

NODE_OPTIONS= node --env-file .env automation/mot/mot.ts "\\\${BROWSER_TAB}" 2>&1 | tee "var/mot/log_\$(date "+%Y_%m_%d_%H_%M_%S").log"
${RESET}

see the map

https://stopsopa.github.io/pages/services/map_points/index.html?pins=%5B%7B%22id%22%3A%22pin_1791505793775_zyyj6%22%2C%22lat%22%3A54.34632%2C%22lng%22%3A-6.63298%2C%22label%22%3A%22Armagh+MOT+Test+Centre%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791505934796_zblrk%22%2C%22lat%22%3A54.573346%2C%22lng%22%3A-5.963345%2C%22label%22%3A%22Balmoral+Driving+Vehicle+Testing%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506036225_fpza1%22%2C%22lat%22%3A54.851958%2C%22lng%22%3A-6.257368%2C%22label%22%3A%22DVA+Test+Centre%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506079914_onjnr%22%2C%22lat%22%3A55.148497%2C%22lng%22%3A-6.650001%2C%22label%22%3A%22Driver+%26+Vehicle+Testing+%28MOT%29Centre+Coleraine%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506149317_yge0w%22%2C%22lat%22%3A54.627242%2C%22lng%22%3A-6.75451%2C%22label%22%3A%22MOT+CENTRE+COOKSTOWN%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506201404_c20ez%22%2C%22lat%22%3A54.448993%2C%22lng%22%3A-6.413425%2C%22label%22%3A%22CRAIGAVON+DVA%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506265828_ion1v%22%2C%22lat%22%3A54.316314%2C%22lng%22%3A-5.703621%2C%22label%22%3A%22DOWNPATRICK+DVA+Test+Centre%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506316996_epmfp%22%2C%22lat%22%3A54.355987%2C%22lng%22%3A-7.61595%2C%22label%22%3A%22Enniskillen+MOT%2FDriving+Test+Centre%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506419065_6ogr1%22%2C%22lat%22%3A54.850136%2C%22lng%22%3A-5.845917%2C%22label%22%3A%22Larne+MOT+Centre%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506480902_c6lvh%22%2C%22lat%22%3A54.512089%2C%22lng%22%3A-6.072808%2C%22label%22%3A%22LISBURN+Driver+%26+Vehicle+Agency%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506571397_zumwl%22%2C%22lat%22%3A54.675131%2C%22lng%22%3A-5.98496%2C%22label%22%3A%22MALLUSK+Driver+%26+Vehicle+Agency+%28DVA%29+Northern+Ireland%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506626203_tp7k3%22%2C%22lat%22%3A54.956181%2C%22lng%22%3A-7.360636%2C%22label%22%3A%22NEWBUILDINGS+Driver+%26+Vehicle+Agency%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506682636_0flom%22%2C%22lat%22%3A54.186749%2C%22lng%22%3A-6.315658%2C%22label%22%3A%22NEWRY+Driver+%26+Vehicle+Testing+Agency%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506731743_7k8fh%22%2C%22lat%22%3A54.584386%2C%22lng%22%3A-5.70979%2C%22label%22%3A%22NEWTOWNARDS+Newtownards+MOT+Test+Centre%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506787207_8cplc%22%2C%22lat%22%3A54.609991%2C%22lng%22%3A-7.328385%2C%22label%22%3A%22OMAGH+DVA+MOT+Centre+Omagh%22%2C%22color%22%3A%22%2334cbea%22%7D%2C%7B%22id%22%3A%22pin_1791506933187_qd61w%22%2C%22lat%22%3A54.542684%2C%22lng%22%3A-5.928905%2C%22label%22%3A%22Headquarters+Driver+%26+Vehicle+Agency%22%2C%22color%22%3A%22%23ea4034%22%7D%2C%7B%22id%22%3A%22pin_1791507084453_mpm12%22%2C%22lat%22%3A54.816279%2C%22lng%22%3A-6.831297%2C%22label%22%3A%22Home%22%2C%22color%22%3A%22%2334ea7a%22%7D%5D

which is embedded also in 
https://stopsopa.github.io/viewer.html?file=/pages/services/map_points/index.html

${RED}at the bottom${RESET}
EEE


`,
      description: "stop server",
      confirm: false,
    },

    ...setup,
  };
};
