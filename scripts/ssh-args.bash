# Wird von den VM-Skripten mit deren Argumenten eingelesen.
usage() {
    echo "Aufruf: ${0##*/} [-i Schlüsseldatei] user@host" >&2
    exit 2
}

ssh_args=()
if [[ ${1:-} == -i ]]; then
    [[ $# == 3 ]] || usage
    if [[ ! -f $2 || ! -r $2 ]]; then
        echo "Schlüsseldatei nicht lesbar: $2" >&2
        exit 2
    fi
    key_path=$2
    if [[ $key_path != /* ]]; then key_path="$PWD/$key_path"; fi
    ssh_args=(-i "$key_path")
    shift 2
fi
[[ $# == 1 && -n ${1:-} && $1 != -* ]] || usage
ssh_args+=(-- "$1")
