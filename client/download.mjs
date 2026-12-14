export function download(name, data, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type: mime })),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
