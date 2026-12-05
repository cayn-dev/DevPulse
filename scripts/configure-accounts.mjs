// Preview first; --apply changes only the named Supabase project's Auth configuration.
import {readFile} from 'node:fs/promises'
const args=process.argv.slice(2)
const project=args.find(a=>!a.startsWith('--'))
if(!/^[a-z0-9]{20}$/.test(project||''))throw Error('Usage: node scripts/configure-accounts.mjs PROJECT_REF [--apply]')
if(args.some(a=>a.startsWith('--')&&a!=='--apply'))throw Error('Unknown option.')
const config=JSON.parse(await readFile(new URL('../config/accounts/auth.json',import.meta.url),'utf8'))
if(!args.includes('--apply')){console.log(JSON.stringify({project,changes:config},null,2));process.exit(0)}
const token=process.env.SUPABASE_ACCESS_TOKEN
if(!token)throw Error('Set SUPABASE_ACCESS_TOKEN in the local process environment. Never commit it or paste it into chat.')
const endpoint='https://api.supabase.com/v1/projects/'+project+'/config/auth'
const options={headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)}
const before=await fetch(endpoint,options)
if(!before.ok)throw Error('Cannot read Auth configuration (HTTP '+before.status+'). No changes made.')
const existing=await before.json()
// Keep redirects already used by this project when applying the DevPulse callbacks.
config.uri_allow_list=[...new Set([...(existing.uri_allow_list||'').split(','),...config.uri_allow_list.split(',')].filter(Boolean))].join(',')
const response=await fetch(endpoint,{...options,signal:AbortSignal.timeout(20000),method:'PATCH',body:JSON.stringify(config)})
if(!response.ok)throw Error('Auth configuration was not accepted (HTTP '+response.status+'). Provider details were not printed.')
const check=await fetch(endpoint,{...options,signal:AbortSignal.timeout(20000)})
if(!check.ok)throw Error('Configuration submitted, but verification could not complete. Check the Supabase dashboard.')
const saved=await check.json()
const missing=Object.keys(config).filter(k=>saved[k]!==config[k])
if(missing.length)throw Error('Verify these settings in Supabase: '+missing.join(', '))
console.log('DevPulse redirects, email confirmation, password policy and email templates verified. SMTP and social providers still require their account credentials.')
