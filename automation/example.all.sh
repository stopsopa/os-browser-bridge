
# Runs all automation examples (automation/example001_*.ts, example002_*.ts ...) one by one,
# in the order of their numbers. Examples are tests too: each asserts its result and exits with
# non zero code when something is wrong, so this script is the way to check in one go that
# the whole automation library (automation/lib) still works.
#
# Stops at the first example which fails and exits with its exit code. Everything the examples
# print, errors included (stderr is redirected to stdout), goes to stdout of this script,
# so the output can be read or piped as one stream to see what went wrong.
#
# Needs: the bridge server running, a browser with the extension, .env in the root of the project
# (and "Allow in Incognito" for the extension, because of example002_private.ts).
# Examples open and close their own tabs in the browser.
#
# Can be called from any directory:
#
#   /bin/bash automation/example.all.sh
#       runs all examples, exit code 0 when all passed
#
#   /bin/bash automation/example.all.sh 7
#       starts from example007, skips the ones with lower numbers (to continue after fixing a failure)
#
#   /bin/bash automation/example.all.sh > var/examples.log
#       the whole output with errors in one file

_SHELL="$(ps -p $$ -o comm=)"; # bash || sh || zsh
_SHELL="$(basename ${_SHELL//-/})"
case ${_SHELL} in
  zsh)
    _DIR="$( cd "$( dirname "${(%):-%x}" )" && pwd -P )"
    _0="$( basename "${(%):-%N}" )"
    _SCRIPT="${(%):-%N}"
    _BINARY="/bin/zsh"
    ;;
  sh)
    # be carefull this will not work when sourcing this file in sh shell
    # will though work when called /bin/sh my_script.sh from any shell
    _DIR="$( cd "$( dirname "${0}" )" && pwd -P )"
    _0="$( basename "${0}" )"
    _SCRIPT="${0}"
    _BINARY="/bin/sh"
    ;;
  *)
    _DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd -P )"
    _0="$( basename "${BASH_SOURCE[0]}" )"
    _SCRIPT="${BASH_SOURCE[0]}"
    _BINARY="/bin/bash"
    ;;
esac
_PWD="$(pwd)"

_ROOT="$(cd "${_DIR}/.." && pwd)"

GREEN=$'\033[32m'
RED=$'\033[31m'
BOLD=$'\033[1m'
RESET=$'\033[0m'

# errors of this script and of the examples go to stdout
exec 2>&1

FROM="${1:-1}"

if [[ ! "${FROM}" =~ ^[0-9]+$ ]]; then
  echo "${0} error: first argument has to be a number of the example to start from, FROM=>${FROM}<"

  exit 1
fi

# examples read .env and are addressed relatively to the root of the project
cd "${_ROOT}" || {
  echo "${0} error: can't enter root of the project, _ROOT=>${_ROOT}<"

  exit 1
}

if [[ ! -f ".env" ]]; then
  echo "${0} error: file .env not found in root of the project, _ROOT=>${_ROOT}<"

  exit 1
fi

# glob expands sorted, so examples run in the order of their numbers
LIST="$(ls automation/example[0-9][0-9][0-9]_*.ts 2> /dev/null)"

if [[ -z "${LIST}" ]]; then
  echo "${0} error: no examples found, pattern=>automation/example[0-9][0-9][0-9]_*.ts< _ROOT=>${_ROOT}<"

  exit 1
fi

PASSED=0

while IFS="\n" read -r FILE; do
  NAME="$(basename "${FILE}")"

  # example007_type_value.ts -> 007, 10# stops bash from reading it as octal number
  NUMBER="${NAME:7:3}"

  if (( 10#${NUMBER} < 10#${FROM} )); then
    continue
  fi

  cat <<EEE

${BOLD}===== ${FILE}${RESET}

EEE

  # stdin from /dev/null, otherwise node would eat the list of files this loop reads from
  node --env-file .env "${FILE}" < /dev/null

  CODE="${?}"

  if [[ "${CODE}" != "0" ]]; then
    cat <<EEE
${RED}
${0} error: example failed, stopping here, FILE=>${FILE}< exit code=>${CODE}<
passed before it: ${PASSED}
to continue from this one after fixing: /bin/bash automation/example.all.sh ${NUMBER}
${RESET}
EEE

    exit "${CODE}"
  fi

  PASSED="$(( PASSED + 1 ))"
done <<< "${LIST}"

cat <<EEE
${GREEN}
all examples passed: ${PASSED}
${RESET}
EEE
