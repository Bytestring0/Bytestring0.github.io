export ZSH=$HOME/.oh-my-zsh
export SHELL=/bin/zsh
export EDITOR=nvim PAGER=less LESS='-R' COLORTERM=truecolor
export PATH=/run/kw/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export HISTFILE=$HOME/.zsh_history
export ZSH_CACHE_DIR=$HOME/.cache/oh-my-zsh
ZSH_THEME=''
DISABLE_AUTO_TITLE=true
zstyle ':omz:update' mode disabled
plugins=(git extract zsh-autosuggestions)
ZSH_AUTOSUGGEST_HIGHLIGHT_STYLE='fg=8'
ZSH_AUTOSUGGEST_MANUAL_REBIND=1
ZSH_AUTOSUGGEST_BUFFER_MAX_SIZE=100
source "$ZSH/oh-my-zsh.sh"
# History is in memory. Avoid an emulated fork for every character.
unset ZSH_AUTOSUGGEST_USE_ASYNC
add-zsh-hook -d precmd omz_termsupport_cwd
PROMPT_EOL_MARK=''

bindkey -e
bindkey '^I' expand-or-complete
bindkey '^[[Z' reverse-menu-complete
bindkey '^R' history-incremental-search-backward
bindkey '^[[1;5C' forward-word
bindkey '^[[1;5D' backward-word
bindkey '^[[3~' delete-char
bindkey '^[[H' beginning-of-line
bindkey '^[[F' end-of-line
bindkey '^[OH' beginning-of-line
bindkey '^[OF' end-of-line
bindkey '^[[A' up-line-or-history
bindkey '^[[B' down-line-or-history
bindkey '^[[C' forward-char
bindkey '^[[D' backward-char
zstyle ':completion:*' menu select
zstyle ':completion:*' list-colors 'di=1;34' 'ln=36' 'ex=32'
compdef _files open
alias ls='ls --color=auto'
alias ll='ls -lah'
alias la='ls -A'
alias blog='cd /blog/articles'
alias lab='cd /workspace'
alias help='cat /blog/README.txt'
KEYTIMEOUT=5
setopt prompt_subst hist_ignore_dups auto_cd
# Read the local branch directly; don't fork git on every keystroke or prompt.
_mizuki_precmd() {
  local head
  typeset -g mizuki_branch=''
  if [[ -r .git/HEAD ]]; then
    head=$(<.git/HEAD)
    local branch=${head#ref: refs/heads/}
    mizuki_branch=" %F{magenta}(${branch//[^a-zA-Z0-9._\/-]/_})%f"
  fi
  print -Pn '\e]0;%~\a'
}
autoload -Uz add-zsh-hook
add-zsh-hook precmd _mizuki_precmd
PROMPT='%F{cyan}%2~%f${mizuki_branch} %(?.%F{green}.%F{red})❯%f '

# Announce readiness only after ZLE owns the tty. Earlier startup output may
# arrive while the kernel is still echoing input.
autoload -Uz add-zle-hook-widget
_mizuki_ready() {
  print -n $'\e]133;B\a'
  add-zle-hook-widget -d line-init _mizuki_ready
}
add-zle-hook-widget line-init _mizuki_ready
