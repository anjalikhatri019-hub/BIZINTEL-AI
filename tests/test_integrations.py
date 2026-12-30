"""Synthetic vendor replies exercise the application without touching an ERP or model host."""
import json
import unittest
from unittest.mock import patch
from xml.etree import ElementTree as ET
from fastapi.testclient import TestClient
from backend.main import app
from backend import integrations as api

DAY = """<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY>
<TALLYMESSAGE><VOUCHER VCHTYPE="Sales">
<DATE>20261201</DATE><VOUCHERNUMBER>0001</VOUCHERNUMBER><PARTYLEDGERNAME>A &amp; B</PARTYLEDGERNAME>
<ALLLEDGERENTRIES.LIST><ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-1,770.00</AMOUNT></ALLLEDGERENTRIES.LIST>
<ALLLEDGERENTRIES.LIST><ISPARTYLEDGER>No</ISPARTYLEDGER><AMOUNT>1,500.00</AMOUNT></ALLLEDGERENTRIES.LIST>
<ALLLEDGERENTRIES.LIST><ISPARTYLEDGER>No</ISPARTYLEDGER><AMOUNT>270.00</AMOUNT></ALLLEDGERENTRIES.LIST>
</VOUCHER></TALLYMESSAGE>
<VOUCHER VCHTYPE="Purchase"><DATE>20261202</DATE><AMOUNT>220</AMOUNT></VOUCHER>
<VOUCHER VCHTYPE="Sales"><DATE>20261203</DATE><ISCANCELLED>Yes</ISCANCELLED><AMOUNT>31000</AMOUNT></VOUCHER>
<VOUCHER VCHTYPE="Sales"><DATE>20261203</DATE><ISOPTIONAL>Yes</ISOPTIONAL><AMOUNT>900</AMOUNT></VOUCHER>
<VOUCHER VCHTYPE="Sales"><DATE>20261129</DATE><AMOUNT>250</AMOUNT></VOUCHER>
<VOUCHER VCHTYPE="Sales"><DATE>20261203</DATE><VOUCHERNUMBER>0002</VOUCHERNUMBER><PARTYLEDGERNAME>C</PARTYLEDGERNAME>
<LEDGERENTRIES.LIST><LEDGERNAME>C</LEDGERNAME><AMOUNT>-25.80</AMOUNT></LEDGERENTRIES.LIST></VOUCHER>
</BODY></ENVELOPE>"""
TALLY = {"company":"R&D <Test>","kind":"Sales","from":"2026-12-01","to":"2026-12-31","port":9000}
MARG = {"service":"MargEDE","code":"testing-only-code","host":"gateway"}
ROUTE = "/api/device/"


class Services(unittest.TestCase):
    def setUp(self):
        self.app=TestClient(app,base_url="http://127.0.0.1:3000",headers={"X-Bizintel":"1"})
        self.addCleanup(self.app.close)
        mock=patch.object(api,"exchange")
        self.upstream=mock.start()
        self.addCleanup(mock.stop)

    def test_tally(self):
        self.upstream.return_value=DAY.encode("utf-16")
        r=self.app.post(ROUTE+"tally",json=TALLY)
        self.assertEqual(r.status_code,200,r.text)
        table=r.json()["sheet"]
        self.assertEqual(len(table["rows"]),2)
        self.assertEqual(table["rows"][0][:6],["2026-12-01","0001","Sales","A & B",1770,-1770])
        self.assertAlmostEqual(sum(row[4] for row in table["rows"]),1795.80)
        host,port,path,xml=self.upstream.call_args.args
        self.assertEqual((host,port,path),("127.0.0.1",9000,"/"))
        request=ET.fromstring(xml)
        self.assertEqual(request.findtext(".//TALLYREQUEST"),"Export")
        self.assertEqual(request.findtext(".//ID"),"DayBook")
        self.assertEqual(request.findtext(".//SVCURRENTCOMPANY"),TALLY['company'])
        self.assertEqual(request.findtext(".//SVFROMDATE"),"1-Dec-2026")
        self.assertEqual(request.findtext(".//SVTODATE"),"31-Dec-2026")
        all_rows=self.app.post(ROUTE+"tally",json={**TALLY,"kind":"All"}).json()["sheet"]["rows"]
        self.assertEqual([r[4] for r in all_rows],[-1770,220,-25.8])

    def test_tally_failures(self):
        for patching in [{"kind":"invalid"},{"port":0},{"from":"2027-03-15"},{"from":"2026-10-40"}]:
            self.assertEqual(self.app.post(ROUTE+"tally",json={**TALLY,**patching}).status_code,422)
        self.upstream.assert_not_called()
        for raw in [b"<ENVELOPE/>",b"<ENVELOPE><LINEERROR>Unknown</LINEERROR></ENVELOPE>",b"bad XML"]:
            self.upstream.return_value=raw
            self.assertEqual(self.app.post(ROUTE+"tally",json=TALLY).status_code,422)

    def test_corporate_marg(self):
        received=[]
        def respond(host,port,path,body):
            self.assertEqual((host,port,path),("wservices.margcompusoft.com",443,"/api/eOnlineData/MargEDE"))
            received.append(body.copy())
            if len(received)==1:
                return json.dumps({"Details":{"Account":[{"ID":1,"Amount":200,"Date":"/Date(1491157800000)/"}],"Stock":[{"Stock":4}]},"Index":"2000","DataStatus":"Pending","Status":"Success"}).encode()
            return json.dumps({"Details":{"Account":[{"ID":2,"Amount":150,"Book":"S"}],"Index":"4000","Datastatus":"Completed","Status":"Sucess"}}).encode()
        self.upstream.side_effect=respond
        r=self.app.post(ROUTE+"marg",json=MARG)
        self.assertEqual(r.status_code,200,r.text)
        self.assertNotIn(MARG["code"], r.text)
        sheets=r.json()["sheets"]
        self.assertEqual(len(sheets),2)
        self.assertEqual(sheets[0]["rows"],[[1,200,"2017-04-03",None],[2,150,None,"S"]])
        self.assertEqual([req["Index"] for req in received],["0","2000"])
        self.assertEqual(received[0]["Datetime"],"")

    def test_mobile_marg(self):
        self.upstream.return_value=json.dumps(json.dumps({"Details":{"Party":[{"Customer":"A"}],"Item":[{"Name":"Bolts"}]},"Datastatus":"Completed"})).encode()
        body={**MARG,"service":"MargMST2017","host":"corporate","margID":"039","table":"Item"}
        r=self.app.post(ROUTE+"marg",json=body)
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(len(r.json()["sheets"]),1)
        self.assertEqual(r.json()["sheets"][0]["rows"],[["Bolts"]])
        self.assertEqual(self.upstream.call_args.args[2],"/api/eOnlineData/MargMST2017")
        self.assertEqual(self.upstream.call_args.args[3]["MargID"],"039")

    def test_marg_partial_page_and_denial(self):
        for value in [{"DataStatus":"Pending","Index":"1","Details":{"Stock":[{"x":4}]}},
                      {"DataStatus":"Pending","Index":"0"},{"Status":"Error","Message":"testing-only-code"},
                      {"Index":"150","Details":{"Stock":[{"x":1}]}}]:
            self.upstream.return_value=json.dumps(value).encode()
            r=self.app.post(ROUTE+"marg",json=MARG)
            self.assertEqual(r.status_code,422)
            self.assertNotIn(MARG["code"],r.text)
            self.assertNotIn("sheets",r.json())

    def test_ollama(self):
        def model(host,port,path,data=None,**kwargs):
            self.assertEqual((host,port),("127.0.0.1",11434))
            if path=="/api/tags":
                return b'{"models":[{"name":"demo:1b"},{"name":"example-cloud"},{"name":"remote","remote_host":"somewhere"}]}'
            self.assertEqual(path,"/api/chat")
            self.assertEqual(data["messages"][0]["content"],"Invoice total?")
            self.assertFalse(data["stream"])
            return b'{"message":{"content":"INR 1770"}}'
        self.upstream.side_effect=model
        r=self.app.post(ROUTE+"models",json={})
        self.assertEqual(r.json()["models"],["demo:1b"])
        self.assertEqual(self.app.post(ROUTE+"chat",json={"model":"demo:1b","prompt":"Invoice total?"}).json()["text"],"INR 1770")
        self.assertEqual(self.app.post(ROUTE+"chat",json={"model":"example-cloud","prompt":"x"}).status_code,422)

    def test_pairing(self):
        path=ROUTE+"ping"
        self.assertEqual(self.app.post(path,json={},headers={"origin":"http://127.0.0.1:3000"}).status_code,200)
        h={"origin":api.SITE,"Sec-Fetch-Site":"cross-site"}
        self.assertEqual(self.app.options(path,headers=h).headers["access-control-allow-origin"],api.SITE)
        self.assertEqual(self.app.post(path,json={},headers=h).status_code,403)
        h["X-Device-Key"]=api.PAIR
        r=self.app.post(path,json={},headers=h)
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.headers["access-control-allow-origin"],api.SITE)
        self.assertEqual(self.app.post("/api/vault",headers=h,json={}).status_code,403)
        self.assertEqual(self.app.post(path,json={},headers={**h,"origin":"https://example.invalid"}).status_code,403)
        self.upstream.assert_not_called()

