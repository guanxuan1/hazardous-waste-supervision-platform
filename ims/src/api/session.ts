// Hide both React content and the standalone record dialog while leaving this document.
export function concealWorkspace() {
  document.documentElement.hidden = true
}

export function returnToPortal(login = true) {
  concealWorkspace()
  window.location.replace(login ? '/#login' : '/')
}
