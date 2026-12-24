import {preview,build} from 'vite'
import {readFileSync} from 'node:fs'
process.env.D1_ID=readFileSync('.cloudflare/local-id','utf8')
const options={mode:'localdev',preview:{port:4193,strictPort:true,host:'127.0.0.1'}}
const {createBuilder}=await import('vite')
await (await createBuilder(options)).buildApp()
const server=await preview(options)
try{await import('./browser.mjs')}finally{await server.close()}
