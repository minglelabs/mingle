import * as THREE from 'three';

// One shallow panoramic texture. Only upload frames near the lower court.
export function snowScreen(){
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=192;
  const c=canvas.getContext('2d')!;
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=false;
  map.minFilter=THREE.LinearFilter;
  const material=new THREE.MeshBasicMaterial({map,toneMapped:false});
  const sky=c.createLinearGradient(0,0,0,192);
  sky.addColorStop(0,'#0a224c');sky.addColorStop(.63,'#2965a1');sky.addColorStop(1,'#87cdf2');
  const snow='#fffaff',fur='#efad67',ink='#301d31',gold='#ffe68c';
  function oval(x:number,y:number,w:number,h:number,color:string){
    c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  function spark(x:number,y:number,r:number){
    c.fillStyle=gold;c.beginPath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,k=i%2?r*.21:r;
      c.lineTo(x+Math.sin(a)*k,y+Math.cos(a)*k*1.42);
    }
    c.closePath();c.fill();
  }
  function sled(x:number,y:number,tilt:number,coat:string,t:number){
    c.save();c.translate(x,y);c.rotate(tilt);
    // Snow spray trails behind the runners.
    for(let j=0;j<11;j++){
      const u=(t*1.45+j*.37)%1;
      oval(-49-u*69,2-(8+j%4*5)*Math.sin(u*Math.PI),3.7*(1-u),3*(1-u),snow);
    }
    c.save();c.translate(-6,-46);c.scale(.78,.78);
    const scarf=coat==='#dc2444'?'#168066':'#e63745';
    c.fillStyle=scarf;c.beginPath();c.moveTo(-26,23);c.lineTo(-89,12+5*Math.sin(t*8));c.lineTo(-74,26);c.lineTo(-87,32);c.lineTo(-29,37);c.fill();
    for(const side of [-1,1]){
      oval(side*29,-30,14,14,fur);oval(side*29,-30,8,8,'#ffada6');
    }
    oval(0,5,49,44,fur);oval(0,16,43,31,'#fff1d7');
    oval(0,31,42,13,scarf);oval(22,40,9,16,scarf);
    for(const side of [-1,1]){
      oval(side*18,-2,5,6,ink);oval(side*18-1,-4,1.8,2,snow);
      oval(side*31,8,8,5,'#ff9295');oval(side*29,25,8,7,'#ffedc7');
    }
    oval(0,5,4,3,ink);
    c.strokeStyle=ink;c.lineWidth=2.4;c.beginPath();c.arc(0,8,6,0,Math.PI);c.stroke();
    oval(0,-33,26,17,coat);oval(0,-26,30,6,snow);oval(10,-49,8,8,snow);
    c.restore();
    // Curled golden runners, red body and bright trim.
    c.lineCap='round';c.lineJoin='round';
    c.beginPath();c.moveTo(-55,3);c.lineTo(48,3);c.quadraticCurveTo(76,3,68,-11);
    c.moveTo(-33,2);c.lineTo(-31,-12);c.moveTo(30,2);c.lineTo(33,-12);
    c.strokeStyle='#8d421d';c.lineWidth=7;c.stroke();c.strokeStyle='#ffca43';c.lineWidth=4;c.stroke();
    c.beginPath();c.moveTo(-55,-40);c.quadraticCurveTo(-40,-37,-36,-28);
    c.lineTo(32,-28);c.quadraticCurveTo(48,-28,51,-42);c.bezierCurveTo(72,-50,73,-23,51,-10);
    c.lineTo(-43,-10);c.closePath();c.fillStyle='#cf1438';c.fill();c.lineWidth=3;c.strokeStyle=gold;c.stroke();
    for(const u of [-27,0,27])spark(u,-19,5);
    oval(57,-38,4,4,gold);
    c.restore();
  }
  let last=-Infinity;
  function draw(t:number){
    if(t>=last&&t-last<1/18)return;
    last=t;
    c.fillStyle=sky;c.fillRect(0,0,2048,192);
    for(let i=0;i<37;i++){
      const x=i*57,h=35+34*(1+Math.sin(i*7.45));
      c.fillStyle=i%2?'#165776':'#154368';
      for(let k=0;k<3;k++){
        const y=163-h+k*h*.224,w=h*(.22+k*.052);
        c.beginPath();c.moveTo(x,y);c.lineTo(x-w,y+h*.56);c.lineTo(x+w,y+h*.56);c.fill();
      }
    }
    for(let i=0;i<13;i++)oval(i*176,194,224,49+11*Math.sin(i*7),'#c2e7ff');
    for(let i=0;i<150;i++)oval((i*137.2+9*Math.sin(t+i))%2048,(i*37+t*(11+i%13))%192,1+i%3,1+i%3,snow);
    for(let i=0;i<38;i++)spark((i*233)%2048,12+(53*i)%119,2+5*(1+Math.sin(3*t+i)));
    c.textAlign='center';c.textBaseline='middle';c.font='900 75px "Malgun Gothic",sans-serif';
    c.strokeStyle='#10284c';c.lineWidth=10;c.lineJoin='round';
    c.shadowColor='#ffe297';c.shadowBlur=7+5*Math.sin(t*2.3);
    c.strokeText('메리 크리스마스',1024,54);
    c.fillStyle='#fff2bd';c.fillText('메리 크리스마스',1024,54);c.shadowBlur=0;
    for(let j=0;j<7;j++)spark(791+78*j,12+4*Math.sin(t+j),1+5*(1+Math.cos(3*t+j*1.7)));
    // Constant spacing keeps the sleds apart even as the animation wraps.
    for(let index=0;index<7;index++){
      const x=((index*2280/7+t*127)%2280)-116;
      const phase=x*.012;
      const y=174+5*Math.sin(phase);
      oval(x,y+5,72,6,'#94bad6');
      sled(x,y,.06*Math.cos(phase),index%2?'#dc2444':'#008568',t+index);
    }
    for(let i=0;i<16;i++)oval(i*142,213,153,43+6*Math.cos(i*4),snow);
  }
  draw(0);
  return {material,update(t:number){
    const before=last;draw(t);if(last!==before)map.needsUpdate=true;
  }};
}
