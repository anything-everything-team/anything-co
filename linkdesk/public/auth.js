import { find, message, request } from "./ui.js"

let googleLoad

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (googleLoad) return googleLoad
  googleLoad = new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = "https://accounts.google.com/gsi/client"
    script.async = true
    script.onload = resolve
    script.onerror = () => {
      script.remove()
      googleLoad = null
      reject(new Error("Google sign-in could not load. Try again."))
    }
    document.head.append(script)
  })
  return googleLoad
}

export function googleSignIn(panel, signedIn) {
  panel.innerHTML = `
    <div class="google-mount"></div>
    <button class="text-button google-retry" type="button" hidden>Retry Google sign-in</button>
    <p class="helper google-status" role="status"></p>`
  const mount = find(".google-mount", panel)
  const retry = find(".google-retry", panel)
  const status = find(".google-status", panel)
  let clientId
  let ready = false
  let loading = false

  function reset() {
    ready = false
    mount.replaceChildren()
  }

  async function show(id) {
    clientId = id
    if (id === undefined) {
      message(status, "Checking sign-in…")
      return
    }
    if (!id) {
      message(status, "Google sign-in is available on the published LinkDesk address.")
      return
    }
    if (ready || loading) return

    loading = true
    retry.hidden = true
    message(status, "Loading Google sign-in…")
    try {
      const [{ nonce }] = await Promise.all([request("/api/auth/challenge", {}), loadGoogle()])
      window.google.accounts.id.initialize({
        client_id: id,
        nonce,
        ux_mode: "popup",
        use_fedcm_for_button: true,
        callback: async ({ credential }) => {
          try {
            await request("/api/auth/google", { credential })
            signedIn()
          } catch (error) {
            reset()
            retry.hidden = false
            message(status, error.message, true)
          }
        }
      })
      window.google.accounts.id.renderButton(mount, { theme: "outline", size: "large", text: "continue_with", shape: "rectangular" })
      ready = true
      message(status)
    } catch (error) {
      retry.hidden = false
      message(status, error.message, true)
    } finally {
      loading = false
    }
  }

  retry.onclick = () => show(clientId)
  return { show, reset }
}

export function accountControl(signedOut, onError) {
  const account = find("#account")
  const signout = find("#sign-out")
  signout.onclick = async () => {
    signout.disabled = true
    try {
      await request("/api/auth/logout", {})
      window.google?.accounts?.id?.disableAutoSelect()
      signedOut()
    } catch (error) {
      onError(error)
    } finally {
      signout.disabled = false
    }
  }
  return signedIn => { account.hidden = !signedIn }
}
