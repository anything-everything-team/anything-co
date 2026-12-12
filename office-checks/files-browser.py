from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

fixture = b'''<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test</title><link rel="stylesheet" href="/office.css"><link rel="stylesheet" href="/drive.css"><main id="test" style="padding:16px"></main><script type="module">
import {mountDrive,mountMail} from '/drive.js';
const root=document.getElementById('test');
const app={demo:true,role:'owner',canEdit:true,person:{id:'demo-person',name:'Demo teammate'},controller:new AbortController(),space:{id:'demo',name:'Demo'},notice:(text,error)=>{document.body.dataset.notice=text;document.body.dataset.error=Boolean(error)},link:(view,id)=>'/#demo/'+view+(id?'/'+id:'')};
await (/mail/.test(location.pathname)?mountMail:mountDrive)(root,app);
</script>'''
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith('/fixture'):
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Content-Length',str(len(fixture)))
            self.end_headers()
            self.wfile.write(fixture)
        else: super().do_GET()
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(Path(__file__).resolve().parents[1] / 'office/public')))
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':390,'height':844},accept_downloads=True)
        errors=[]
        page.on('pageerror', lambda e:errors.append(str(e)))
        page.goto(origin+'/fixture/drive')
        expect(page.get_by_role('heading',name='Drive',exact=True)).to_be_visible()
        page.get_by_role('button',name='New folder').click()
        page.get_by_role('dialog').get_by_label('Name',exact=True).fill('Client files')
        page.get_by_role('button',name='Create folder').click()
        page.get_by_role('button',name='Client files',exact=False).click()
        page.locator('input[type=file]').set_input_files({'name':'Sample notes.txt','mimeType':'text/plain','buffer':b'Hello world'})
        expect(page.get_by_role('button',name='Sample notes.txt',exact=False)).to_be_visible()
        page.get_by_role('button',name='Star item').click()
        page.get_by_role('button',name='Starred',exact=True).click()
        expect(page.get_by_role('button',name='Sample notes.txt',exact=False)).to_be_visible()
        with page.expect_download() as capture:
            page.locator('li').filter(has_text='Sample notes.txt').get_by_role('button',name='Download file').click()
        assert Path(capture.value.path()).read_bytes()==b'Hello world'
        page.locator('li').filter(has_text='Sample notes.txt').get_by_role('button',name='Move to Trash').click()
        page.get_by_role('dialog').get_by_role('button',name='Move to Trash',exact=True).click()
        page.get_by_role('button',name='Trash',exact=True).click()
        page.get_by_role('button',name='Restore',exact=True).click()
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        page.goto(origin+'/fixture/mail')
        page.get_by_role('button',name='Studio launch checklist',exact=False).click()
        expect(page.get_by_role('heading',name='Studio launch checklist')).to_be_visible()
        page.get_by_role('button',name='Reply',exact=True).click()
        reply=page.get_by_role('dialog')
        expect(reply.get_by_role('checkbox',name='Avery Park',exact=False)).to_be_checked()
        reply.get_by_label('Message',exact=True).fill('Thanks for the checklist.')
        reply.get_by_role('button',name='Send message').click()
        expect(page.get_by_role('button',name='Sent',exact=True)).to_have_attribute('aria-pressed','true')
        page.get_by_role('button',name='Re: Studio launch checklist',exact=False).click()
        expect(page.get_by_text('Thanks for the checklist.',exact=True)).to_be_visible()
        page.get_by_role('button',name='Archive message',exact=True).click()
        page.get_by_role('button',name='Archive',exact=True).click()
        expect(page.get_by_role('button',name='Re: Studio launch checklist',exact=False)).to_be_visible()
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        assert not errors,errors
        print('Mobile browser: Drive folder/upload/download/star/restore, Mail read/reply/archive, and layout checks passed.')
finally:
    server.shutdown()
