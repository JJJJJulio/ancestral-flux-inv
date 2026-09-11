import test from 'node:test'
import assert from 'node:assert/strict'
import {siteView} from '../src/lib/site-navigation.js'
import {parseArchiveRoute} from '../src/lib/archive-flow.js'

test('original home remains the application default',()=>{
 assert.equal(siteView({pathname:'/',hash:''}),'home')
 assert.equal(siteView({pathname:'/',hash:'#/inicio'}),'home')
})
test('existing laboratory and volume coexist with the additional library',()=>{
 for(const [pathname,view]of [['/laboratorio','lab'],['/volumen','volume'],['/biblioteca','archive'],['/pieza/jc_041','archive']]){
  assert.equal(siteView({pathname,hash:''}),view)
  assert.equal(siteView({pathname:'/',hash:'#'+pathname}),view)
 }
})
test('leaving a direct library URL goes back to the original views',()=>{
 assert.equal(siteView({pathname:'/biblioteca',hash:'#/inicio'}),'home')
 assert.equal(siteView({pathname:'/biblioteca',hash:'#/laboratorio'}),'lab')
 assert.equal(parseArchiveRoute('#/pieza/jc_041').id,'jc_041')
})
