import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './entrada';
import type {EntornoPublicacion}from'../cloudflare.config';

const entorno={API_NEON:'https://api-prueba.neon.tech',ARCHIVOS:{fetch:async()=>new Response('app')}} as unknown as EntornoPublicacion;
test('la instalación anterior conserva su origen y el enlace al compartir',async()=>{
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response(null,{status:303,headers:{Location:'https://biblioteca.quantumhive.com.ar/recibir?text=reel'}});
    const r=await worker.fetch(new Request('https://app-biblioteca-inteligente.sergiopalomba05.workers.dev/share-target',{method:'POST',body:'text=reel'}),entorno);
    assert.equal(r.status,303);assert.equal(r.headers.get('Location'),'https://app-biblioteca-inteligente.sergiopalomba05.workers.dev/recibir?text=reel');
  }finally{globalThis.fetch=original;}
});
test('el dominio canónico mantiene su redirección y no recibe URLs de otro origen',async()=>{
  const original=globalThis.fetch;
  try{
    const destino='https://biblioteca.quantumhive.com.ar/recibir?text=reel';
    globalThis.fetch=async()=>new Response(null,{status:303,headers:{Location:destino}});
    const r=await worker.fetch(new Request('https://biblioteca.quantumhive.com.ar/share-target',{method:'POST',body:'text=reel'}),entorno);
    assert.equal(r.headers.get('Location'),destino);
  }finally{globalThis.fetch=original;}
});
test('el proxy conserva Origin para que el backend rechace un formulario ajeno',async()=>{
  const original=globalThis.fetch;let recibido:string|null=null;
  try{
    globalThis.fetch=async(_u,op)=>{recibido=new Headers(op?.headers).get('Origin');return Response.json({error:'origen rechazado'},{status:403});};
    const r=await worker.fetch(new Request('https://app-biblioteca-inteligente.sergiopalomba05.workers.dev/api/neon-auth/sign-up/email',{method:'POST',headers:{Origin:'https://ajeno.example'},body:'{}'}),entorno);
    assert.equal(recibido,'https://ajeno.example');assert.equal(r.status,403);
  }finally{globalThis.fetch=original;}
});
