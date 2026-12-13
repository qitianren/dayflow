import React from 'react'

export function Brand(){
  return <svg width="38" height="38" viewBox="0 0 40 40" fill="none">
    <defs><linearGradient id="mark" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#66b2ff"/><stop offset=".65" stopColor="#346aff"/><stop offset="1" stopColor="#274ce9"/></linearGradient></defs>
    <path d="M4 13.2 11.6 5h10.6a15.1 15.1 0 1 1 0 30H3l8.1-9h10.8a6.1 6.1 0 1 0 0-12.2H4Z" fill="url(#mark)"/>
    <path d="M2 24.4 9.5 16h14l-7.4 8.4z" fill="#5084ff"/>
  </svg>
}
export function Avatar(){
  return <svg className="avatar" viewBox="0 0 44 44">
    <circle fill="#d5e5ff" cx="22" cy="22" r="22"/>
    <path fill="#3155b3" d="M5 44q2-13 16-13t18 13"/>
    <path fill="#ebaf8e" d="M18 26h9v8q-4 6-9 0z"/>
    <path fill="#ffcfaa" d="M11 17q1-10 12-9 11 1 10 13l-2 7q-1 5-9 5-9-1-10-10-5-4-1-6"/>
    <path fill="#243552" d="M12 26q-7-6-4-14 2-4 7-5 11-8 18 1 6 3 2 13l-3-4-3-6q-1 6-9 6l3-4q-2 4-9 6l-1 5z"/>
    <path d="M19 21v2m10-2v2m-7 5q2 2 4 0" stroke="#503b3d" strokeWidth="1.7" strokeLinecap="round" fill="none"/>
    <path d="M14 24h3m13 0h2" stroke="#f49e8a" strokeWidth="2"/>
  </svg>
}

// A fixed seed gives the ridgelines, forests and ripples the same shape on every visit.
function landscape(){
  let seed=8372
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  function edge(points, roughness){
    let line='M'+points[0].join(' ')
    for(let i=1;i<points.length;i++){
      const [a,b]=points[i-1], [x,y]=points[i]
      const n=Math.ceil(Math.hypot(a-x,b-y)/2.6)
      for(let j=1;j<n;j++)line+='L'+(a+(x-a)*j/n+(random()-.5)*roughness).toFixed(1)+' '+(b+(y-b)*j/n+(random()-.5)*roughness).toFixed(1)
      line+='L'+x+' '+y
    }
    return line+'Z'
  }
  const rock=(fill,p,rough=4)=><path d={edge(p,rough)} fill={fill}/>
  function forest(x1,x2,y1,y2,h,color,n,curve=0){
    const floor=x=>y1+(y2-y1)*x+curve*Math.sin(x*3.14)
    const base=Array.from({length:31},(_,i)=>[x1+(x2-x1)*i/30,floor(i/30)])
    return <g fill={color}><polygon points={[...base,[x2,205],[x1,205]].join(' ')}/>
      {Array.from({length:n},(_,i)=>{
        const t=random(), height=h*(.18+random()*.92)*(.3+.7*(y1>y2?t:1-t))
        return <use href="#fir" key={i} transform={'translate('+(x1+(x2-x1)*t)+' '+(floor(t)+1)+') scale('+height/100+')'}/>
      })}</g>
  }
  return <svg className="landscape" viewBox="0 0 1150 196" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#96c6ff"/><stop offset=".55" stopColor="#e1f1ff"/><stop offset="1" stopColor="#fcf9e8"/></linearGradient>
      <linearGradient id="lake" x2="0" y2="1"><stop stopColor="#d0e9fc"/><stop offset="1" stopColor="#70b3ed"/></linearGradient>
      <linearGradient id="fade"><stop stopColor="#e7f1ff"/><stop offset=".18" stopColor="#e7f1ff" stopOpacity=".96"/><stop offset=".52" stopColor="#e7f1ff" stopOpacity="0"/></linearGradient>
      <radialGradient id="glow"><stop stopColor="#fff6cd"/><stop offset="1" stopColor="#fffbed" stopOpacity="0"/></radialGradient>
      <path id="fir" d="M-1 1 -1-14 -21-10 -13-18 -21-17 -11-27 -17-25 -8-35 -16-33 -7-45 -14-43 -6-54 -12-52 -5-62 -9-61 -4-72 -7-71 -2-83 -4-81 0-100 4-83 2-85 7-70 4-72 9-61 5-63 11-50 6-53 14-42 8-44 16-32 10-33 18-22 12-24 22-13 15-15 21-9 1-14 1 1Z"/>
      <g id="cloud" fill="white"><path d="M0 20q9-4 20-4 3-6 13-5 10-16 30-7 10-2 19 9 12 0 18 5l39 2z"/><path d="m-21 23 66-2 15 2z"/></g>
    </defs>
    <rect width="1150" height="196" fill="url(#sky)"/>
    <ellipse cx="753" cy="92" rx="206" ry="119" fill="url(#glow)"/>
    <circle cx="754" cy="76" r="32" fill="#fffce9"/>
    <g opacity=".7"><use href="#cloud" transform="translate(508 29) scale(1.35 .84)"/>
      <use href="#cloud" transform="translate(448 45) scale(.84 .43)"/>
      <use href="#cloud" transform="translate(934 15) scale(1.48 .65)"/>
      <use href="#cloud" transform="translate(818 49) scale(.76 .34)"/>
      <use href="#cloud" transform="translate(684 71) scale(.68 .21)"/></g>
    {rock('#c1dcf9',[[250,98],[464,62],[571,92],[635,79],[700,102],[727,93],[762,107],[821,80],[850,85],[940,65],[1150,89],[1150,150],[250,150]])}
    {rock('#9cc5f4',[[274,93],[380,87],[441,53],[467,65],[480,60],[541,91],[564,88],[600,101],[627,96],[672,113],[711,119],[756,128],[797,110],[854,83],[899,81],[926,56],[969,33],[1001,51],[1016,50],[1087,86],[1150,62],[1150,155],[270,155]])}
    {rock('#71a9e8',[[770,133],[843,98],[900,68],[914,70],[964,34],[979,48],[1016,68],[1042,61],[1145,107],[1150,146],[770,152]])}
    {rock('#e8f3ff',[[815,115],[900,68],[914,70],[964,34],[989,53],[977,49],[990,68],[960,48],[957,60],[948,53],[934,76],[938,62],[912,86],[892,77],[869,96],[874,86]],2.8)}
    {rock('#538fd5',[[962,36],[1018,69],[1041,60],[1081,84],[1080,111],[970,125],[896,136],[927,111],[960,95],[942,94],[989,81],[979,62]],3)}
    {rock('#7ab0ed',[[297,93],[423,68],[468,79],[504,95],[531,87],[563,92],[620,121],[677,132],[700,144],[256,154]])}
    {rock('#5895dc',[[288,120],[370,84],[430,96],[482,97],[542,117],[590,123],[647,145],[285,160]])}
    {rock('#417fc8',[[782,145],[831,128],[884,119],[922,103],[990,93],[1060,58],[1091,70],[1150,28],[1150,153]])}
    <rect x="280" y="143" width="870" height="54" fill="url(#lake)"/>
    <path fill="#9bc7f3" d="M377 144h300l-147 49zm413 0h329l-183 51-92-37Z"/>
    <g opacity=".75">{Array.from({length:115},(_,i)=>{
      const y=random()*52,x=i<55?748+(random()-.5)*(35+y*1.3):445+random()*595
      return <rect key={i} x={x} y={144+y} width={random()*32+1} height={random()*1.1+.3} fill={i<55?'#ffffef':'#dff2ff'}/>
    })}</g>
    <g fill="#316399"><path d="M643 47q9-1 13 4 2-6 11-8-8 5-10 11-5-5-14-7M682 32q5-1 10 3 1-4 9-5-6 2-8 8-4-4-11-6M690 58q5-1 8 2 3-4 7-4-5 3-7 7-3-4-8-5"/></g>
    <svg y="0" height="152" width="1150">{forest(230,644,83,151,23,'#4687d1',245,6)}{forest(818,1160,152,79,36,'#336db2',255,15)}</svg>
    <svg y="0" height="174" width="1150">{forest(253,573,108,175,37,'#2e72bf',180,-7)}{forest(874,1170,174,96,56,'#205698',214,4)}</svg>
    {forest(236,527,141,198,56,'#225fa8',114,2)}
    {forest(937,1170,199,130,78,'#123f7d',105,2)}
    <g fill="#123f7d"><use href="#fir" transform="translate(1105 164) scale(1.24)"/><use href="#fir" transform="translate(1144 156) scale(1.42)"/></g>
    <rect width="1150" height="196" fill="url(#fade)"/>
  </svg>
}
export const scenery=landscape()

