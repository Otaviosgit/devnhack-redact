// O usuário escolhe a entrada dentro da própria aba do editor.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') })
})
