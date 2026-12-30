"""Read-only data sources, and generation using a local Ollama model."""
from __future__ import annotations

import hmac
import json
import math
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from http.client import HTTPConnection, HTTPSConnection, HTTPException
from xml.etree import ElementTree as XML

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

SITE = "https://bizintel-ai-studio.aquacarp2048.chatgpt.site"
PAIR = secrets.token_urlsafe(18)
router = APIRouter(prefix="/api/device")
MAX = 20 * 1024 * 1024
MARG_HOSTS = {"gateway": "wservices.margcompusoft.com", "corporate": "corporate.margerp.com"}
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


class InputError(ValueError):
    pass


def send(obj, status=200):
    return JSONResponse(obj, status_code=status, headers={"Cache-Control":"no-store"})


def permitted(request):
    origin = request.headers.get("origin", "")
    if request.headers.get("x-bizintel") != "1":
        return False
    if origin == SITE:
        key = request.headers.get("x-device-key", "")
        return key.isascii() and hmac.compare_digest(key, PAIR)
    if request.headers.get("sec-fetch-site", "") == "cross-site":
        return False
    if not origin:
        return True
    return origin in ("http://" + request.headers.get("host", ""),
                      "http://localhost:3000", "http://127.0.0.1:3000")


def exchange(host, port, path, data=None, xml=False, timeout=35):
    # Only the fixed read endpoints below may call this function. Never follow redirects.
    if host == "127.0.0.1":
        conn = HTTPConnection(host, port, timeout=timeout)
    else:
        if host not in MARG_HOSTS.values() or port != 443:
            raise InputError("Unrecognised gateway.")
        conn = HTTPSConnection(host, port, timeout=timeout)
    try:
        if data is not None:
            body = data if xml else json.dumps(data, ensure_ascii=False).encode("utf-8")
            mime = "text/xml; charset=utf-8" if xml else "application/json"
            conn.request("POST", path, body, {"Content-Type":mime,"Accept-Encoding":"identity"})
        else:
            conn.request("GET", path, headers={"Accept-Encoding":"identity"})
        result = conn.getresponse()
        if not 200 <= result.status < 300:
            raise InputError(f"Service returned HTTP {result.status}. Check the selected service and access.")
        buf = result.read(MAX + 1)
        if len(buf) > MAX:
            raise InputError("The service returned more than 20 MB. Choose a smaller register or date range.")
        return buf
    except (OSError, HTTPException) as exc:
        service = "Marg" if port == 443 else "Ollama" if port == 11434 else "Tally"
        raise InputError(f"Cannot reach {service}. Check that it is running, enabled and reachable.") from exc
    finally:
        conn.close()


def checked_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise InputError("Use a valid start and end date.")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise InputError("Check the date range.") from exc


def tally_request(company, start, end):
    env = XML.Element("ENVELOPE")
    header = XML.SubElement(env, "HEADER")
    for k, v in (("VERSION","1"), ("TALLYREQUEST","Export"), ("TYPE","Data"), ("ID","DayBook")):
        XML.SubElement(header,k).text = v
    variables = XML.SubElement(XML.SubElement(XML.SubElement(env, "BODY"), "DESC"), "STATICVARIABLES")
    XML.SubElement(variables,"SVEXPORTFORMAT").text = "$$SysName:XML"
    if company:
        XML.SubElement(variables,"SVCURRENTCOMPANY").text = company
    for k, d in (("SVFROMDATE", start), ("SVTODATE", end)):
        XML.SubElement(variables, k, TYPE="Date").text = f"{d.day}-{MONTHS[d.month-1]}-{d.year}"
    return XML.tostring(env, encoding="utf-8")


def tally_money(value):
    value = str(value or "").strip().replace(",","").replace("₹","")
    value = re.sub(r"^(?:INR|Rs\.?)\s*", "", value, flags=re.I)
    if not re.fullmatch(r"[+-]?\d{1,16}(?:\.\d{1,8})?",value):
        return None
    try:
        return float(Decimal(value))
    except InvalidOperation:
        return None


def parse_tally(raw, kind, start, end):
    try:
        encoding = "utf-16" if raw[:2] in (b"\xff\xfe",b"\xfe\xff") else "utf-16le" if raw[:2]==b"<\0" else "utf-8-sig"
        txt = raw.decode(encoding)
        if re.search(r"<!DOCTYPE|<!ENTITY",txt,re.I):
            raise InputError("The XML has unsupported declarations.")
        txt = re.sub(r"&#(?:0*[0-8]|0*1[1-2]|0*1[4-9]|0*2[0-9]|0*3[01]|x0*4);|[\x00-\x08\x0b\x0c\x0e-\x1f]", "",txt,flags=re.I)
        root=XML.fromstring(txt)
    except (XML.ParseError,UnicodeError) as exc:
        raise InputError("Tally did not return a readable Day Book. Check the port and selected company.") from exc
    if root.find(".//LINEERROR") is not None or root.findtext(".//HEADER/STATUS","1").strip() in ("0","-1"):
        raise InputError("Tally declined the Day Book request. Confirm your company name and access rights.")
    records=[]
    excluded=0
    for voucher in root.iter("VOUCHER"):
        def val(k):
            return (voucher.findtext(k) or "").strip()
        tx_type=val("VOUCHERTYPENAME") or voucher.get("VCHTYPE","").strip()
        if kind != "All" and tx_type.casefold()!=kind.casefold():
            continue
        if any(val(k).casefold() in ("yes","true","1") for k in ("ISCANCELLED","ISOPTIONAL","ISDELETED")):
            excluded+=1
            continue
        dt=val("DATE") or val("EFFECTIVEDATE")
        try:
            d=datetime.strptime(dt,"%Y%m%d").date() if len(dt)==8 else checked_date(dt)
        except ValueError as exc:
            raise InputError("A voucher has an invalid date. Check the Day Book before importing.") from exc
        if not start<=d<=end:
            continue
        party=val("PARTYLEDGERNAME") or val("PARTYNAME")
        ledger= [el for el in voucher if el.tag in ("LEDGERENTRIES.LIST","ALLLEDGERENTRIES.LIST")]
        matched=[el for el in ledger if (el.findtext("ISPARTYLEDGER") or "").strip().lower()=="yes"]
        if not matched and party:
            matched=[el for el in ledger if (el.findtext("LEDGERNAME") or "").strip().casefold()==party.casefold()]
        parts=[tally_money(el.findtext("AMOUNT")) for el in matched]
        if parts and None not in parts:
            amount=round(sum(parts),6)
            if not party:
                party=(matched[0].findtext("LEDGERNAME") or "").strip()
        else:
            amount=tally_money(val("AMOUNT"))
        number=val("VOUCHERNUMBER") or val("MASTERID")
        measure=abs(amount) if kind!="All" and amount is not None else amount
        records.append([d.isoformat(),number or None,tx_type or None,party or None,measure,amount,val("GUID") or val("MASTERID") or None])
    if not records:
        raise InputError("No matching vouchers. Check the company, dates and voucher type, or select All vouchers for custom types.")
    if len(records)>100000:
        raise InputError("Over 100,000 vouchers. Select a shorter period.")
    if not any(r[4] is not None for r in records):
        raise InputError("No party or voucher amounts could be identified. Check the register or export the original worksheet.")
    label = ("Voucher" if kind=="All" else kind)+" amount (INR)"
    detail = "Signed party amounts across mixed voucher types. This total is not sales." if kind=="All" else "Shows absolute voucher amounts. Check reversals against the signed party amount."
    return {"name":"Tally · "+kind+" · "+start.isoformat()+" to "+end.isoformat(),
            "headers":["Date","Voucher number","Voucher type","Party",label,"Signed amount (INR)","Voucher ID"],
            "source":"Tally","rows":records,"note":detail+f" Excluded {excluded} cancelled, deleted or optional vouchers. Blank amounts need review."}


def tally(body):
    company=body.get("company","")
    if not isinstance(company,str) or len(company)>150 or not company.isprintable() and company:
        raise InputError("Check your company name.")
    port=body.get("port",9000)
    if type(port) is not int or not 1024<=port<=65535 or port in (3000,3001,8000,8010,11434):
        raise InputError("Enter your Tally HTTP port, usually 9000.")
    start,end=checked_date(body.get("from")),checked_date(body.get("to"))
    if end<start or (end-start).days>366:
        raise InputError("Choose a period of up to one year with the start before the end.")
    kind=body.get("kind")
    if kind not in ("All","Sales","Purchase","Credit Note","Debit Note","Receipt","Payment"):
        raise InputError("Choose a valid register.")
    raw=exchange("127.0.0.1",port,"/",tally_request(company.strip(),start,end),xml=True)
    return {"sheet":parse_tally(raw,kind,start,end)}


def decode_json(raw):
    try:
        data=json.loads(raw)
        if isinstance(data,str):
            data=json.loads(data)
        if not isinstance(data,dict):
            raise ValueError()
        return data
    except (ValueError, UnicodeError) as exc:
        raise InputError("Unexpected response. Confirm that the selected API provides JSON for this account.") from exc


def lookup(obj,key,default=None):
    return next((v for k,v in obj.items() if k.casefold()==key.casefold()),default)


def marg_value(v):
    if isinstance(v,str):
        text=v.strip()
        m=re.fullmatch(r"/Date\((-?\d{1,15})(?:[+-]\d+)?\)/",text)
        if m:
            try:
                return datetime.fromtimestamp(int(m[1])/1000,timezone(timedelta(hours=5,minutes=30))).date().isoformat()
            except (OverflowError, ValueError, OSError):
                pass
        return text or None
    if isinstance(v,(dict,list)):
        return json.dumps(v,ensure_ascii=False)
    if isinstance(v,float) and not math.isfinite(v):
        return None
    return v


def marg(body):
    service=body.get("service","MargEDE")
    code=body.get("code")
    if service not in ("MargEDE","MargMST2017") or not isinstance(code,str) or not code.strip() or len(code)>128:
        raise InputError("Enter the Marg company code issued for your API plan.")
    if body.get("host","gateway") not in ("gateway","corporate"):
        raise InputError("Select the gateway issued for your plan.")
    host=MARG_HOSTS[body.get("host","gateway")]
    params={"CompanyCode":code.strip(),"Datetime":"","Index":"0"}
    if service=="MargMST2017":
        mid=body.get("margID")
        if not isinstance(mid,str) or not re.fullmatch(r"[0-9]{1,16}",mid):
            raise InputError("Enter the Marg ID issued for the mobile plan.")
        params["MargID"]=mid
    table=body.get("table","")
    if not isinstance(table,str) or len(table)>100:
        raise InputError("Choose a table from the Marg response.")
    data={}
    seen=set()
    size=0
    for page in range(25):
        raw=exchange(host,443,"/api/eOnlineData/"+service,params)
        size+=len(raw)
        if size>40*1024*1024:
            raise InputError("This Marg response exceeds 40 MB. Use a smaller export.")
        res=decode_json(raw)
        details=lookup(res,"Details",res)
        if isinstance(details,str):
            details=decode_json(details)
        if not isinstance(details,dict):
            raise InputError("No supported Marg data. Check your company code, plan and gateway.")
        def field(key):
            return str(lookup(res,key,lookup(details,key,""))).strip()
        if field("Status").lower() not in ("","true","success","sucess","ok","1","successful"):
            raise InputError("Marg declined the request. Confirm API activation, company code, gateway and plan.")
        for k,v in details.items():
            if not isinstance(v,list) or not v or not all(isinstance(o,dict) for o in v):
                continue
            if not table or table==k:
                records=data.setdefault(k,[])
                records.extend(v)
                if len(records)>100000:
                    raise InputError("This Marg table contains over 100,000 rows. Use a smaller export.")
        flag=field("DataStatus").lower()
        if flag in ("completed","complete","finished","done"):
            break
        if not flag:
            if field("Index") not in ("","0"):
                raise InputError("Marg returned an index without a completion status. Import stopped to avoid partial totals.")
            break
        cursor=field("Index")
        if not cursor.isdigit() or cursor in seen or cursor==params["Index"]:
            raise InputError("The Marg page index did not advance. No partial data was imported.")
        seen.add(cursor)
        params["Index"]=cursor
    else:
        raise InputError("Too many Marg pages. Use a smaller export to avoid incomplete results.")
    if not data:
        raise InputError("No records returned. Check the selected table, Marg access and data synchronization.")
    sheets=[]
    for key,rows in data.items():
        heads=list(dict.fromkeys(k for obj in rows for k in obj if k.strip()))
        if not heads or len(heads)>200 or len(rows)*len(heads)>2000000:
            raise InputError("The selected Marg table exceeds the column or cell limit.")
        sheets.append({"name":"Marg · "+key,"source":"Marg","headers":heads,
          "rows":[[marg_value(r.get(h)) for h in heads] for r in rows],
          "note":"Marg "+key+" · Check the measure, book and voucher type before interpreting totals. Microsoft date values use Indian Standard Time."})
    return {"sheets":sheets}


def models():
    payload=decode_json(exchange("127.0.0.1",11434,"/api/tags",timeout=5))
    names=[]
    for model in payload.get("models",[]) or []:
        if not isinstance(model,dict):
            continue
        name=model.get("name") or model.get("model")
        if not isinstance(name,str) or not name or "cloud" in name.lower() or model.get("remote_model") or model.get("remote_host"):
            continue
        names.append(name)
    return {"models":names}


def chat(body):
    name=body.get("model")
    if not isinstance(name,str) or name not in models()["models"]:
        raise InputError("Choose a locally installed Ollama model. Cloud models are disabled.")
    prompt=body.get("prompt","")
    if not isinstance(prompt,str) or not 1<=len(prompt)<=16000:
        raise InputError("Please shorten your question or data selection.")
    req={"model":name,"stream":False,"messages":[{"role":"user","content":prompt}],
         "options":{"temperature":0.15,"num_predict":550,"num_ctx":4096}}
    result=decode_json(exchange("127.0.0.1",11434,"/api/chat",req,timeout=155))
    message=result.get("message") or {}
    answer=message.get("content","") if isinstance(message,dict) else ""
    if not isinstance(answer,str) or not answer.strip():
        raise InputError("The model did not return an answer. Try another local chat model.")
    return {"text":answer.strip()[:12000]}


@router.post("/{action}")
def device(action:str,request:Request,body:dict):
    if not permitted(request):
        return send({"error":"Pair again with the new code displayed in your Windows launcher."},403)
    try:
        if action=="ping":
            return send({"device":"BIZINTEL AI"})
        if action=="tally":
            return send(tally(body))
        if action=="marg":
            return send(marg(body))
        if action=="models":
            return send(models())
        if action=="chat":
            return send(chat(body))
        return send({"error":"Unknown device action."},404)
    except InputError as exc:
        return send({"error":str(exc)},422)
    except (ValueError,TypeError,OverflowError,RecursionError):
        return send({"error":"Invalid service response. Check the source settings and try again."},422)

