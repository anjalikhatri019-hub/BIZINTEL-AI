import io
import tempfile
import unittest
from pathlib import Path
from openpyxl import Workbook
from fastapi.testclient import TestClient
from backend.main import app
from backend import accounts

class Improvements(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.old=accounts.DB
        accounts.DB=Path(self.tmp.name)/'test.sqlite3'
        self.c=TestClient(app,base_url='http://localhost:3000',headers={'X-Bizintel':'1'})
    def tearDown(self):
        self.c.close(); accounts.DB=self.old; self.tmp.cleanup()
    def workbook(self):
        w=Workbook(); w.active.title='Blank'
        s=w.create_sheet('Sales'); s.append(['Business title']); s.append(['Date','Sales (INR)']); s.append(['2026-01-01',100]); s.append(['2026-02-01',250])
        t=w.create_sheet('Broken'); t.append(['X','X']); t.append([1,2])
        stream=io.BytesIO(); w.save(stream); return stream.getvalue()
    def test_blank_first_sheet_header_and_partial_success(self):
        import json
        data=self.workbook()
        r=self.c.post('/upload/inspect',files={'file':('book.xlsx',data)})
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()['sheets'][1]['header'],2)
        r=self.c.post('/upload/process',files={'file':('book.xlsx',data)},data={'selection':json.dumps([{'name':'Sales','header':2},{'name':'Broken','header':1}])})
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()['tables'][0]['rows'],[['2026-01-01',100],['2026-02-01',250]])
        self.assertEqual(len(r.json()['warnings']),1)
    def test_csv_custom_header(self):
        r=self.c.post('/upload/process',files={'file':('report.csv',b'Title,\nDate,Sales\n2026-01-01,10\n')},data={'selection':'[{"name":"CSV","header":2}]'})
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()['tables'][0]['headers'],['Date','Sales'])
    def test_pdf_export(self):
        tables={'Summary':[['Dataset','Sales'],['Currency','INR'],['Total',38833.6]],
                'Forecast':[['Period','Estimate','Model'],['Jul 2026',1234,'Moving average']],
                'Quality':[['Column','Type','Missing','Unique'],['Sales','Number',0,21]]}
        r=self.c.post('/api/export',json={'tables':tables})
        self.assertEqual(r.status_code,200,r.text[:100] if r.status_code!=200 else '')
        self.assertTrue(r.content.startswith(b'%PDF'))
        self.assertIn('application/pdf',r.headers['content-type'])
        extended={**tables,'Scenarios':[['Period','Baseline','Scenario','Difference','Target','Gap'],['Jul 2026',100,120,20,130,-30]],
                  'Accuracy':[['Period','Actual','Prediction','Error'],['Jun 2026',90,95,5]]}
        extended_pdf=self.c.post('/api/export',json={'tables':extended})
        self.assertEqual(extended_pdf.status_code,200)
        self.assertIn(b'/Count 5',extended_pdf.content,'Each optional forecast section must be rendered on its own page')
        self.assertEqual(self.c.post('/api/export',json={'tables':{**tables,'Scenarios':'invalid'}}).status_code,400)
        self.assertEqual(self.c.post('/api/export',json={'tables':{}}).status_code,400)

    def test_invalid_selection(self):
        for value in ('{}','null','[]','[1]'):
            r=self.c.post('/upload',files={'file':('a.csv',b'A,B\n1,2')},data={'selection':value})
            self.assertEqual(r.status_code,422)
    def test_backup_isolation_atomic_restore(self):
        r=self.c.post('/api/signup',json={'name':'A','email':'a@example.invalid','password':'test-example-pass'})
        self.assertEqual(r.status_code,200)
        entry={'name':'Forecast','kind':'report','sheet':{'name':'x','headers':['Sales'],'rows':[[20]]},'config':{'value':0,'forecast':{'horizon':6,'model':'Moving average','adjustment':19,'target':500000}}}
        self.assertEqual(self.c.post('/api/vault',json=entry).status_code,201)
        backup=self.c.get('/api/backup').json()
        self.assertEqual(backup['items'][0]['config']['forecast']['horizon'],6)
        self.assertEqual(backup['items'][0]['config']['forecast']['adjustment'],19)
        self.assertEqual(backup['items'][0]['config']['forecast']['target'],500000)
        bad={**backup,'items':[entry,{**entry,'sheet':{'headers':['X'],'rows':[[1,2]]}}]}
        self.assertEqual(self.c.post('/api/backup',json=bad).status_code,400)
        self.assertEqual(len(self.c.get('/api/vault').json()['items']),1)
        self.assertEqual(self.c.post('/api/backup',json=backup).json()['restored'],1)
        other=TestClient(app,base_url='http://localhost:3000',headers={'X-Bizintel':'1'})
        self.assertEqual(other.get('/api/backup').status_code,401)
        other.post('/api/signup',json={'name':'B','email':'b@example.invalid','password':'test-example-pass'})
        self.assertEqual(other.get('/api/backup').json()['items'],[]); other.close()


class Cancellation(unittest.IsolatedAsyncioTestCase):
    async def test_disconnect_stops_worker(self):
        import multiprocessing
        from fastapi import HTTPException
        from backend.import_jobs import run_job
        class Disconnected:
            async def is_disconnected(self): return True
        before={p.pid for p in multiprocessing.active_children()}
        with self.assertRaises(HTTPException) as raised:
            await run_job(Disconnected(), 'parse', b'A,B\n1,2', '.csv')
        self.assertEqual(raised.exception.status_code,499)
        self.assertEqual({p.pid for p in multiprocessing.active_children()},before)
