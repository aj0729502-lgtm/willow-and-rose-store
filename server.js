require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const brandSync = require('./brand-sync');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const production = process.env.NODE_ENV === 'production';
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
fs.mkdirSync(dataDir, { recursive: true });
// On hosted deployments, seed the persistent disk with the bundled brand directory once.
const bundledBrands = path.join(__dirname, 'data', 'brands.json');
const persistentBrands = path.join(dataDir, 'brands.json');
if (!fs.existsSync(persistentBrands) && fs.existsSync(bundledBrands)) fs.copyFileSync(bundledBrands, persistentBrands);
const bundledSyncStatus = path.join(__dirname, 'data', 'brand-sync-status.json');
const persistentSyncStatus = path.join(dataDir, 'brand-sync-status.json');
if (!fs.existsSync(persistentSyncStatus) && fs.existsSync(bundledSyncStatus)) fs.copyFileSync(bundledSyncStatus, persistentSyncStatus);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.includes('replace_with')) {
  console.error('ERROR: Set JWT_SECRET to a random secret of at least 32 characters in .env');
  process.exit(1);
}
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.startsWith('replace_with')) {
  console.error('ERROR: Set ADMIN_EMAIL and a unique ADMIN_PASSWORD in .env');
  process.exit(1);
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '18mb' })); // Short-lived base64 try-on inputs; never written to disk
app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }));
const db = new Database(path.join(dataDir, 'willow.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, created_at TEXT NOT NULL, customer_name TEXT NOT NULL,
 customer_email TEXT NOT NULL, delivery_address TEXT NOT NULL, currency TEXT NOT NULL,
 payment_preference TEXT NOT NULL, items_json TEXT NOT NULL, total REAL NOT NULL,
 status TEXT NOT NULL DEFAULT 'new', admin_note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS appointments (
 id TEXT PRIMARY KEY, created_at TEXT NOT NULL, name TEXT NOT NULL,
 email TEXT NOT NULL, preference TEXT NOT NULL, preferred_time TEXT NOT NULL,
 notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new'
);
`);

const inventory = [
{id:1,name:'The City Edit',cat:'Women',price:54,tag:'New season',img:'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=750&q=82'},
{id:2,name:'Soft Tailored Blazer',cat:'Women',price:68,tag:'Willow edit',img:'https://images.unsplash.com/photo-1551232864-3f0890e580d9?auto=format&fit=crop&w=750&q=82'},
{id:3,name:'Weekend Midi Dress',cat:'Women',price:59,tag:'Easy style',img:'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=750&q=82'},
{id:4,name:'Everyday Statement Bag',cat:'Accessories',price:42,tag:'Bestseller',img:'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=750&q=82'},
{id:5,name:'Minimal Jewellery Edit',cat:'Accessories',price:28,tag:'Finishing touch',img:'https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=750&q=82'},
{id:6,name:'The Soft Scarf',cat:'Accessories',price:24,tag:'Everyday essential',img:'https://images.unsplash.com/photo-1601924994987-69e26d50dc26?auto=format&fit=crop&w=750&q=82'},
{id:7,name:"Girls' Weekend Set (12+)",cat:'Girls (12+)',price:35,tag:'Parent/guardian purchase',img:'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=750&q=82'},
{id:8,name:'Everyday Cotton Basics',cat:'Innerwear',price:22,tag:'Soft essentials',img:'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?auto=format&fit=crop&w=750&q=82'},
{id:9,name:'Studio Active Leggings',cat:'Sportswear',price:38,tag:'Move comfortably',img:'https://images.unsplash.com/photo-1506629905607-d9f7b3c7a9d1?auto=format&fit=crop&w=750&q=82'},
{id:10,name:'Everyday Training Top',cat:'Sportswear',price:26,tag:'Active edit',img:'https://images.unsplash.com/photo-1518310383802-640c2de311b2?auto=format&fit=crop&w=750&q=82'},
{id:11,name:'Soft Lounge Pyjama Set',cat:'Nightwear',price:44,tag:'Relaxed comfort',img:'https://images.unsplash.com/photo-1596755389378-c31d21fd1273?auto=format&fit=crop&w=750&q=82'},
{id:12,name:'Cosy Knit Lounge Set',cat:'Nightwear',price:49,tag:'Wind-down favourite',img:'https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=750&q=82'},
{id:13,name:'Slow Morning Journal',cat:'Lifestyle',price:16,tag:'Mindful moments',img:'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=750&q=82'},
{id:14,name:'Self-care Edit',cat:'Lifestyle',price:32,tag:'Feel-good pick',img:'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=750&q=82'},
{id:15,name:'Classic Everyday Trainers',cat:'Lifestyle',price:52,tag:'Off-duty style',img:'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=750&q=82'},
{id:16,name:'Lightweight Trench Coat',cat:'Women',price:89,tag:'Seasonal layer',img:'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=750&q=82'}
];
const clean = (v, max=500) => typeof v === 'string' ? v.trim().slice(0,max) : '';
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const makeId = () => crypto.randomUUID();

app.get('/api/health', (_req,res) => res.json({ok:true,service:'Willow & Rose backend',time:new Date().toISOString(),integrations:{orders:'active',admin:'active',payment:process.env.PAYMENT_PROVIDER==='payoneer'&&process.env.PAYONEER_CHECKOUT_URL?'configured URL only':'not configured',bodyScan:process.env.BODY_SCAN_PROVIDER==='3dlook'&&process.env.BODY_SCAN_API_TOKEN?'credentials present; adapter still needs provider schema validation':'disabled'}}));
app.get('/api/products', (_req,res) => res.json({products:inventory}));
app.get('/api/brands', (_req,res) => { try { const data=JSON.parse(fs.readFileSync(path.join(dataDir,'brands.json'),'utf8')); res.set('Cache-Control','public, max-age=300'); res.json(data); } catch { res.status(500).json({error:'Brand directory unavailable'}); } });
app.get('/api/brand-sync/status', (_req,res) => res.json(brandSync.getStatus()));

app.post('/api/orders', (req,res) => {
  const b=req.body||{}, c=b.customer||{};
  const name=clean(c.name,120), email=clean(c.email,180).toLowerCase(), address=clean(c.address,1000);
  const currency=['GBP','USD'].includes(b.currency)?b.currency:null;
  const payment=clean(b.payment_preference,100);
  if(!name||!validEmail(email)||!address||!currency) return res.status(400).json({error:'Please provide a valid name, email, delivery address and currency.'});
  if(!Array.isArray(b.items)||b.items.length<1||b.items.length>50) return res.status(400).json({error:'Your basket is empty or invalid.'});
  const items=[]; let total=0;
  for(const raw of b.items){
    const p=inventory.find(x=>x.id===Number(raw.product_id)); const q=Number(raw.quantity);
    if(!p||!Number.isInteger(q)||q<1||q>20) return res.status(400).json({error:'One of the products or quantities is invalid.'});
    items.push({product_id:p.id,name:p.name,quantity:q,unit_price:p.price,line_total:Math.round(p.price*q*100)/100}); total+=p.price*q;
  }
  total=Math.round(total*100)/100;
  const id='AW-'+new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+crypto.randomBytes(3).toString('hex').toUpperCase();
  db.prepare('INSERT INTO orders (id,created_at,customer_name,customer_email,delivery_address,currency,payment_preference,items_json,total,status) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(id,new Date().toISOString(),name,email,address,currency,payment,JSON.stringify(items),total,'new');
  // Payment is deliberately not marked paid. Connect an approved provider before collecting money.
  res.status(201).json({ok:true,order_id:id,total,currency,status:'new',message:`Order request ${id} saved. The store team must confirm availability, delivery and payment separately.`});
});

app.post('/api/appointments', (req,res)=>{
  const b=req.body||{}, name=clean(b.name,120), email=clean(b.email,180).toLowerCase();
  if(!name||!validEmail(email)) return res.status(400).json({error:'A valid name and email are required.'});
  const id=makeId(); db.prepare('INSERT INTO appointments (id,created_at,name,email,preference,preferred_time,notes) VALUES (?,?,?,?,?,?,?)')
    .run(id,new Date().toISOString(),name,email,clean(b.preference,120),clean(b.preferred_time,200),clean(b.notes,1000));
  res.status(201).json({ok:true,request_id:id,message:'Appointment request saved. It is not confirmed until the store replies.'});
});

app.post('/api/chat', (req,res)=>{
  const message=clean(req.body?.message,1000).toLowerCase();
  if(!message) return res.status(400).json({error:'Enter a message.'});
  let reply='I can help with Willow & Rose products, sizing and order requests. This is the store assistant demo; please confirm stock, delivery and returns with the store team.';
  if(/delivery|shipping|return|refund/.test(message)) reply='Delivery and returns policies must be published and confirmed by the store before purchase. This backend does not yet have live courier or returns integrations.';
  else if(/payment|payoneer|card|paypal/.test(message)) reply='Online payment is not connected yet. Do not send card details in chat. The store team must confirm payment instructions separately.';
  else if(/order|basket|checkout|buy/.test(message)) reply='Checkout requests can now be saved by the backend. After submitting, keep the order reference and wait for the store to confirm stock, shipping and payment.';
  else if(/size|fit|measure/.test(message)) reply='Use the product-specific size chart for final selection. The body-photo feature is local preview only and does not calculate measurements or upload photos.';
  res.json({reply,mode:'safe-demo-fallback'});
});

// Adult virtual try-on through FASHN. Input/output images are handled in memory and never saved by Willow.
const tryOnLimiter=rateLimit({windowMs:60*60*1000,limit:8,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Try-on limit reached for now. Please try again later.'}});
const imageDataUri=(v)=>typeof v==='string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length<7_500_000;
app.post('/api/virtual-try-on',tryOnLimiter,async(req,res)=>{
  const b=req.body||{};
  if(!process.env.FASHN_API_KEY) return res.status(503).json({error:'Real AI try-on is not active yet. Configure FASHN_API_KEY in the server environment.'});
  if(b.ageConfirmed!==true || b.consent!==true) return res.status(400).json({error:'Confirm you are 18+ and consent to sending both images to the virtual try-on provider.'});
  if(!imageDataUri(b.personImage)||!imageDataUri(b.garmentImage)) return res.status(400).json({error:'Upload a valid JPG, PNG or WEBP person photo and garment photo. Each image must be under 5 MB.'});
  try {
    const headers={Authorization:`Bearer ${process.env.FASHN_API_KEY}`,'Content-Type':'application/json'};
    const startResp=await fetch('https://api.fashn.ai/v1/run',{method:'POST',headers,signal:AbortSignal.timeout(20000),body:JSON.stringify({model_name:'tryon-v1.6',inputs:{model_image:b.personImage,garment_image:b.garmentImage,category:'auto',mode:'balanced',output_format:'jpeg',return_base64:true,num_samples:1,moderation_level:'conservative'}})});
    const startData=await startResp.json().catch(()=>({}));
    if(!startResp.ok||!startData.id) return res.status(502).json({error:'The try-on provider could not start the request. Check API key, credits and image quality.'});
    let result=null;
    for(let i=0;i<18;i++){
      await new Promise(r=>setTimeout(r,1500));
      const poll=await fetch(`https://api.fashn.ai/v1/status/${encodeURIComponent(startData.id)}`,{headers:{Authorization:`Bearer ${process.env.FASHN_API_KEY}`},signal:AbortSignal.timeout(10000)});
      const d=await poll.json().catch(()=>({}));
      if(!poll.ok) throw new Error('Provider status check failed');
      if(d.status==='completed'){result=d;break;}
      if(d.status==='failed') return res.status(502).json({error:'AI try-on could not process these images. Try a clear, fully clothed photo and a clear garment photo.'});
    }
    if(!result) return res.status(504).json({error:'Try-on is taking longer than expected. Please try again; Willow does not save images.'});
    const output=Array.isArray(result.output)?result.output[0]:null;
    if(typeof output!=='string'||!output.startsWith('data:image/')) return res.status(502).json({error:'Provider did not return a temporary image result. Please retry.'});
    res.set('Cache-Control','no-store');
    return res.json({ok:true,image:output,privacy:'Result returned to this browser only; Willow does not save input or output images.'});
  } catch(e){
    console.error('Virtual try-on provider error:',String(e.message||e).slice(0,160));
    return res.status(502).json({error:'Virtual try-on is temporarily unavailable. Please retry later.'});
  }
});
// 3D body measurement scanning is separate and remains disabled until a vetted provider and its current API/retention terms are configured.
app.post('/api/body-scan', (_req,res)=>res.status(503).json({error:'3D body scanning is not connected. Virtual try-on does not measure the body.'}));

const loginLimiter=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many login attempts. Try again later.'}});
app.post('/api/admin/login',loginLimiter,async(req,res)=>{
  const email=clean(req.body?.email,180).toLowerCase(), password=typeof req.body?.password==='string'?req.body.password:'';
  const expectedEmail=process.env.ADMIN_EMAIL.toLowerCase();
  // Hash configured password at startup; timing-safe compare for email is not security-critical here.
  const matchEmail=email===expectedEmail;
  const matchPassword=await bcrypt.compare(password,adminPasswordHash);
  if(!matchEmail||!matchPassword) return res.status(401).json({error:'Invalid login details.'});
  const token=jwt.sign({sub:expectedEmail,role:'admin'},process.env.JWT_SECRET,{expiresIn:'2h',issuer:'willow-and-rose'});
  res.json({token,expires_in:7200});
});
const adminPasswordHash=bcrypt.hashSync(process.env.ADMIN_PASSWORD,12);
function requireAdmin(req,res,next){
  const token=(req.headers.authorization||'').startsWith('Bearer ')?req.headers.authorization.slice(7):'';
  try{const claims=jwt.verify(token,process.env.JWT_SECRET,{issuer:'willow-and-rose'});if(claims.role!=='admin')throw new Error('role');req.admin=claims;next();}
  catch(_){return res.status(401).json({error:'Admin sign-in required.'});}
}
app.get('/api/admin/brand-sync/status',requireAdmin,(_req,res)=>res.json(brandSync.getStatus()));
app.post('/api/admin/brand-sync/run',requireAdmin,async(_req,res)=>{try{const result=await brandSync.runSync({manual:true});res.json(result);}catch(e){res.status(500).json({error:'Brand sync failed',detail:String(e.message||e).slice(0,200)});}});
app.get('/api/admin/integrations/status',requireAdmin,(_req,res)=>res.json({
  ai:{configured:Boolean(process.env.OPENAI_API_KEY),model:process.env.OPENAI_MODEL||'gpt-4o-mini',provider:'OpenAI-compatible API'},
  brandSync:{enabled:String(process.env.BRAND_SYNC_ENABLED||'true').toLowerCase()==='true',intervalHours:Math.max(1,Number(process.env.BRAND_SYNC_INTERVAL_HOURS||24))},
  payoneer:{configured:process.env.PAYMENT_PROVIDER==='payoneer'&&Boolean(process.env.PAYONEER_CHECKOUT_URL),note:'Hosted checkout URL alone is not a verified payment integration.'},
  virtualTryOn:{configured:Boolean(process.env.FASHN_API_KEY),provider:'FASHN API',model:'tryon-v1.6',note:'18+ only; explicit consent required; images not saved by Willow.'},
  bodyScan:{configured:false,note:'3D body measurements require a separate provider integration and age assurance; currently disabled.'},
  emailVerification:{configured:false,note:'No email delivery provider configured.'}
}));
app.post('/api/admin/integrations/test-ai',requireAdmin,async(_req,res)=>{
  if(!process.env.OPENAI_API_KEY) return res.status(400).json({ok:false,error:'AI API key is not configured. Add OPENAI_API_KEY to the server .env file, restart, then test again.'});
  const base=(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1/chat/completions').trim();
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),15000);
  try{
    const r=await fetch(base,{method:'POST',signal:controller.signal,headers:{authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4o-mini',max_tokens:25,temperature:0,messages:[{role:'user',content:'Reply with exactly: Willow AI connection successful.'}]})});
    const body=await r.json().catch(()=>({}));
    if(!r.ok) return res.status(502).json({ok:false,error:`AI provider returned HTTP ${r.status}. Check the API key, model and billing.`});
    res.json({ok:true,message:'AI provider connection test passed.',model:process.env.OPENAI_MODEL||'gpt-4o-mini'});
  }catch(e){res.status(502).json({ok:false,error:e.name==='AbortError'?'AI provider timed out.':'Could not reach AI provider. Check server internet and API settings.'});}
  finally{clearTimeout(timer);}
});
app.post('/api/admin/agent/chat',requireAdmin,async(req,res)=>{
  const message=clean(req.body?.message,1800);
  if(!message) return res.status(400).json({error:'Please enter a message.'});
  if(!process.env.OPENAI_API_KEY) return res.status(503).json({error:'Willow AI is not connected yet. Add OPENAI_API_KEY to the server .env file and restart the server. The API key is never requested in this chat.'});
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),20000);
  try{
    const r=await fetch((process.env.OPENAI_BASE_URL||'https://api.openai.com/v1/chat/completions').trim(),{method:'POST',signal:controller.signal,headers:{authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4o-mini',temperature:0.35,max_tokens:500,messages:[{role:'system',content:'You are Willow, a warm, professional FEMALE AI operations assistant for Willow & Rose, a UK-focused fashion storefront. Speak in clear English or Roman Urdu matching the user. Help with fashion categories, official brand metadata sync, website operations, setup instructions and integration status. Be honest: you cannot claim to have changed external accounts, deployed the site, processed payments, or connected a provider unless tool status explicitly confirms it. Never ask users to paste API keys/passwords into chat; tell them to put secrets in server environment variables. Do not invent retailer prices, stock, official product images, payment status, or legal assurances. For payment, email verification, and body-scan integrations, explain that provider credentials, contracts and verification are required. The site has 10 curated retailer links and scheduled public homepage metadata refresh; retailer requests may fail and this does not equal product-feed syncing.'},{role:'user',content:message}]})});
    const body=await r.json().catch(()=>({})); if(!r.ok)return res.status(502).json({error:`AI provider returned HTTP ${r.status}. Check the API key/model/billing in server settings.`});
    const reply=body.choices?.[0]?.message?.content?.trim(); if(!reply)return res.status(502).json({error:'AI provider returned no text.'}); res.json({reply,assistant:'Willow',gender:'female'});
  }catch(e){res.status(502).json({error:e.name==='AbortError'?'Willow AI timed out. Please retry.':'Could not reach the AI provider. Check server internet and API settings.'});}
  finally{clearTimeout(timer);}
});
app.get('/api/admin/orders',requireAdmin,(req,res)=>{
  const rows=db.prepare('SELECT id,created_at,customer_name,customer_email,delivery_address,currency,payment_preference,items_json,total,status,admin_note FROM orders ORDER BY created_at DESC LIMIT 300').all();
  res.json({orders:rows.map(r=>({...r,items:JSON.parse(r.items_json)}))});
});
app.patch('/api/admin/orders/:id',requireAdmin,(req,res)=>{
  const status=clean(req.body?.status,30); const allowed=['new','contacted','confirmed','dispatched','completed','cancelled'];
  if(!allowed.includes(status)) return res.status(400).json({error:'Invalid order status.'});
  const note=clean(req.body?.admin_note,1000); const result=db.prepare('UPDATE orders SET status=?,admin_note=? WHERE id=?').run(status,note,clean(req.params.id,80));
  if(!result.changes)return res.status(404).json({error:'Order not found.'}); res.json({ok:true});
});
app.get('/api/admin/appointments',requireAdmin,(_req,res)=>res.json({appointments:db.prepare('SELECT * FROM appointments ORDER BY created_at DESC LIMIT 300').all()}));

app.use(express.static(path.join(__dirname,'public'),{extensions:['html']}));
app.get('/admin',(_req,res)=>res.sendFile(path.join(__dirname,'public','admin.html')));
app.get('/ai-agent',(_req,res)=>res.sendFile(path.join(__dirname,'public','ai-agent.html')));
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:'Unexpected server error.'});});
app.listen(PORT,()=>{console.log(`Willow & Rose server running at http://localhost:${PORT}`);brandSync.startScheduler();});
