// ?nosave&dev 専用。fetch + eval 後 await __renderCompareTest.check()。
// 描画二重更新、同条件の乱数列、全候補shader、保存形式を対象にする。
(async () => {
  if (!new URLSearchParams(location.search).has('nosave')) throw new Error('?nosave 専用');
  const a = window.__aqua, v = a.view;
  const { STIR_TUNE } = await import('/src/aquarium/AquaStir.ts');
  const next = () => new Promise(requestAnimationFrame);
  const frames = [];
  const capture = label => {
    const canvas=document.createElement('canvas');canvas.width=480;canvas.height=270;
    canvas.getContext('2d').drawImage(v.renderer.domElement,0,0,480,270);frames.push({label,canvas});
  };
  const check = async () => {
    const keep={...a.COMPARE}, old=STIR_TUNE.method, freeze=a.freeze;
    const errors=[], methods=[];
    const assert=(ok,msg)=>{if(!ok) errors.push(msg);};
    a.freeze=true;a.board.setState('hidden');
    const e={kind:'test',x:a.crab.x,z:a.crab.z,y:a.world.contactSurfaceBelow(a.crab.x,a.crab.y+0.2,a.crab.z)+0.03,power:1,radius:0.5};
    const sig=()=>JSON.stringify([v.siltFx.g.n,Array.from(v.siltFx.g.p.slice(0,v.siltFx.g.n*3)),v.siltFx.c.n,Array.from(v.siltFx.c.p.slice(0,v.siltFx.c.n*3)),Array.from(v.siltFx.c.size.slice(0,v.siltFx.c.n))]);
    const cam=v.camera.position.toArray();
    try {
      v.siltFx.replay(e);v.siltFx.update(0.8,cam,null);const one=sig();
      v.siltFx.replay(e);for(let i=0;i<48;i++)v.siltFx.update(1/60,cam,null);
      assert(sig()===one,'fixed replay differs with frame batching');
      let updates=0;const update=v.siltFx.update.bind(v.siltFx);
      v.siltFx.update=(...args)=>{updates++;return update(...args);};
      try {
        a.COMPARE.method=5;a.COMPARE.right=5;a.COMPARE.split=1;
        v.render(a.settings,a.camera,a.crab,1,0);
        assert(updates===1,'split updates silt more than once');assert(v.compareStats.length===2,'split does not draw twice');
        updates=0;a.COMPARE.split=0;v.render(a.settings,a.camera,a.crab,1,0);
        assert(updates===1 && v.compareStats.length===1,'single draws extra pass');
      } finally {v.siltFx.update=update;}
      for(let method=0;method<6;method++) {
        a.COMPARE.method=method;
        for(let i=0;i<150;i++){await next();if(v.compareStats[0]?.method===method && v.compareStats[0].ready && !v.comparison.busy)break;}
        v.render(a.settings,a.camera,a.crab,1,0);capture('地形 '+String.fromCharCode(65+method));
        assert(v.compareStats[0]?.ready,`method ${method} not ready`);
        assert(v.renderer.getContext().getError()===0,`method ${method} WebGL error`);
        methods.push({...v.compareStats[0]});
      }
      a.COMPARE.method=5;
      for(let method=0;method<6;method++) {
        STIR_TUNE.method=method;v.render(a.settings,a.camera,a.crab,1,0);capture('砂煙り '+method);
        assert(v.renderer.getContext().getError()===0,`silt ${method} WebGL error`);
      }
      assert(!v.renderer.info.programs.some(p=>p.diagnostics && !p.diagnostics.runnable),'shader link failure');
      const saved=a.dev.exportJson();
      a.dev.setMany({'compare.method':2,'compare.right':3,'compare.split':1,'compare.siltRight':4,'stir.method':5},'比較検証');
      const round=a.dev.exportJson();a.dev.set('compare.method',0);a.dev.importJson(JSON.stringify(round));
      assert(a.COMPARE.method===2 && a.COMPARE.right===3 && a.COMPARE.siltRight===4 && STIR_TUNE.method===5,'settings roundtrip');
      a.dev.importJson(JSON.stringify(saved));
      return {pass:errors.length===0,errors,methods,replayGrains:v.siltFx.g.n,replayClouds:v.siltFx.c.n,frames:frames.length};
    } finally {Object.assign(a.COMPARE,keep);STIR_TUNE.method=old;v.siltFx.stopReplay();a.freeze=freeze;}
  };
  const sheet = (start=0,count=6) => {
    const sheet=document.createElement('canvas');sheet.width=960;sheet.height=Math.ceil(count/2)*294;
    const ctx=sheet.getContext('2d');ctx.fillStyle='#0e161a';ctx.fillRect(0,0,sheet.width,sheet.height);
    for(let i=0;i<count;i++){const f=frames[start+i];if(!f)continue;const x=i%2*480,y=Math.floor(i/2)*294;ctx.drawImage(f.canvas,x,y);ctx.fillStyle='white';ctx.font='15px sans-serif';ctx.fillText(f.label,x+8,y+287);}
    return sheet.toDataURL('image/jpeg',0.88);
  };
  window.__renderCompareTest={check,frames,capture,sheet};
  return 'render compare test ready';
})()
