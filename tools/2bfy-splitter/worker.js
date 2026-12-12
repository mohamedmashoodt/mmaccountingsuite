'use strict'
importScripts('xlsx.full.min.js','parser.js')
self.onmessage = async ({data:file}) => {
  try {
    const result = await Splitter.parseFile(file)
    self.postMessage({result})
  } catch (error) {
    self.postMessage({error:error.message || 'Could not read the statement.'})
  }
}
