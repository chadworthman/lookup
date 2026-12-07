const url=process.argv[2];
const list=await (await fetch("http://127.0.0.1:9333/json/new?"+encodeURIComponent(url),{method:"PUT"})).json();
const ws=new WebSocket(list.webSocketDebuggerUrl);let id=0;
const send=(m,p={})=>ws.send(JSON.stringify({id:++id,method:m,params:p}));
ws.onmessage=e=>{const d=JSON.parse(e.data);if(d.method==="Runtime.consoleAPICalled"){const t=d.params.args.map(a=>a.value).join(" ");if(t.startsWith("PERF"))console.log(t)}};
ws.onopen=()=>{send("Runtime.enable")};
setTimeout(()=>process.exit(0),12000);
