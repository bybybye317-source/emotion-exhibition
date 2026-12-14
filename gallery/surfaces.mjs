// All colours in this small scene are specified in display RGB. The soft
// contact terms share the same measured distances as the collision layout.
import { material } from './common.mjs';

const sheet = `
varying vec3 pos,norm;
varying vec2 st;
uniform float surface;
float roughLine(float dist,float width){
  float pixel=max(fwidth(dist),.00006);
  return 1.-smoothstep(width-pixel*.5,width+pixel*.86,abs(dist));
}
vec3 floorPaint(vec3 P,vec3 V){
  vec2 xz=P.xz;
  float edge=min(min(P.x+4.304,6.235-P.x),min(P.z+9.21,14.8-P.z));
  float wall=boxd(xz-vec2(.203,-4.258),vec2(4.362,.058));
  float nearWall=max(.0,min(edge,wall));
  vec3 t=texture2D(paperMap,xz*.24).rgb-.5;
  vec3 fine=texture2D(paperMap,xz*vec2(.927,.813)).rgb-.5;
  vec3 blot=texture2D(paperMap,xz*vec2(.08,.102)+.611).rgb-.5;
  float down=texture2D(paperMap,xz*vec2(.11,.836)).r-.5;
  vec2 seams=(xz+vec2(1.43,1.785))/vec2(3.85,3.45);
  vec2 u=(fract(seams+.5)-.5)*vec2(3.85,3.45)+.005*fine.r;
  float d=min(abs(u.x),abs(u.y));
  float dirty=clamp1(.34+t.r*2.4+blot.r);
  float value=.537-.035*smoothstep(2.,9.,P.x)+.228*t.r+.191*blot.r+.137*fine.g+.154*down+.12*fine.b;
  value+=.018*(hash(floor(seams))-.5);
  value-=.08*smoothstep(.163,.35,-fine.r);
  // Compressed bands of afternoon light at the foot of the clerestory.
  float rays=xz.x+.29*xz.y+3.51;
  float haze=spot(xz+vec2(3.053,1.02),vec2(2.59,3.74));
  float glare=exp(-sq((rays+.04)/1.15));
  float feather=.08+.18*clamp1((P.x+4.2)/3.4);
  float shade=1.-smoothstep(.43-feather,.43+feather,abs(fract((P.z-.49*P.x+.28)/1.58)-.5));
  float sun=(.45+.49*shade)*(.241*glare+.18*haze)*(.89+.10*fine.b);
  value+=sun+.098*exp(-sq((rays-.89)*1.92))*haze;
  // A second, weaker reflection from the two panes on the approach.
  vec2 along=vec2(P.x*.69+P.z*.72,P.z*.69-P.x*.72);
  float pool=spot(along-vec2(2.66,3.77),vec2(3.14,1.28));
  value+=.112*pool*(.79+.18*cos((P.z-.68*P.x)*3.34)+.22*blot.g);
  value+=.032*spot(xz-vec2(-1.67,7.97),vec2(2.45,1.8));
  value+=.131*spot(vec2(P.x-.72+.46*(P.z-13.2),P.z-13.52),vec2(1.35,2.07));
  value-=.091*exp(-abs(P.z-14.737)*12.)*(1.-smoothstep(1.28,1.4,abs(P.x-.62)));
  // Reflections are broad and broken up by the rough cement finish.
  vec3 R=reflect(-V,vec3(0.,1.,0.));
  vec2 crossP=P.zy+R.zy*(-4.304-P.x)/min(R.x,-.01);
  float shin=exp(-sq((crossP.y-3.54+.33*t.b)*.6))*(1.-smoothstep(4.6,6.86,abs(crossP.x-.33)));
  value+=.067*shin*smoothstep(.08,.6,-R.x);
  value-=.105*exp(-nearWall*3.26)+.109*exp(-nearWall*52.)+.016*exp(-nearWall*.63);
  value-=.024*exp(-d*56.)+roughLine(d,.00155)*(.073+.075*dirty);
  float pl=max(.0,boxd(xz-vec2(2.11,.46),vec2(.21)));
  value-=.128*exp(-pl*4.7)+.21*exp(-pl*104.);
  value-=.097*spot(xz-vec2(2.394,.372),vec2(.67,.32));
  value-=.094*spot(vec2(P.x-2.86,.26*(P.x-2.86)+P.z-.28),vec2(.83,.242));
  float scatter=.45*open;
  float head=spot(xz-vec2(.225,-.176),vec2(.832,.37)+scatter);
  float h2=spot(xz-vec2(.547,-.36),vec2(1.11,.63)+scatter);
  float h3=spot(vec2(P.x-.173,.214*P.x+P.z+.12),vec2(.715,.31)+scatter);
  value-=(.077*head+.048*h2+.081*h3)*(.93+.67*t.r+fine.r*.26)*(1.-.68*open);
  vec2 dx=xz-vec2(-1.60,-.92);
  dx=mat2(.93,.37,-.37,.93)*dx;
  value-=.08*spot(dx,vec2(.88,.185));
  float hoop=length((dx-vec2(-.19,-.119))/vec2(.98,.226));
  value-=.054*exp(-sq((hoop-1.)*5.0));
  value-=.043*spot(xz-vec2(-2.405,-.35),vec2(.65,.88));
  value-=.135*exp(-max(.0,boxd(xz-vec2(-2.89,6.16),vec2(.26,1.05)))*4.);
  value-=.098*exp(-max(.0,boxd(xz-vec2(-.45,-7.7),vec2(1.38,.23)))*4.);
  float rear=smoothstep(-6.,-4.16,P.z);
  value*=.96+.04*rear;
  value-=.049*spot(xz-vec2(4.79,-4.627),vec2(1.13,1.75));
  // A fleeting diffuse footprint at a clicked destination, never a graphic marker.
  value+=.036*spot(P.xz-tap.xz,vec2(.15))*exp(-3.1*max(.0,second-tapAt));
  if(value>.84)value=.84+.137*(1.-exp(-7.3*(value-.84)));
  vec3 col=vec3(1.034,1.,.977)*value;
  col+=vec3(-.009,-.001,.013)*smoothstep(0.,.37,sun);
  col+=vec3(0.,.012,.019)*t.r;
  return col;
}
vec3 planePaint(vec3 P,vec3 N, vec3 V){
  bool endWall=abs(N.z)>.7, ceil=abs(N.y)>.65, panel=surface>1.5 && surface<2.5;
  vec2 u=endWall?P.xy:P.zy;
  if(ceil)u=P.xz;
  vec3 rough=texture2D(paperMap,u*.664).rgb-.5;
  vec3 t=texture2D(paperMap,u*vec2(.201,.239)+.379).rgb-.5;
  float roller=texture2D(paperMap,u*vec2(.997,.121)).g-.5;
  float base=panel?.651:(ceil?.582:.615);
  float sunwall=spot(P.zy+vec2(.62,-.275),vec2(2.05,.991))*smoothstep(.6,1.,N.x);
  if(ceil)base+=.094*spot(P.xz-vec2(-3.5,1.01),vec2(3.42,6.37))-.0024*(P.x+2.);
  base+=.046*rough.r+.019*rough.g+.029*rough.b+.078*t.r+.028*roller;
  base+=.025*P.y/4.11-.022*P.x/6.;
  base+=.036*spot(P.xy-vec2(-2.3,1.3),vec2(2.15,1.71))*max(N.z,.0);
  base-=.034*spot(P.xy-vec2(3.54,1.995),vec2(2.272,1.63))*max(N.z,.0);
  // Daylight on chalk plaster, softened by translucent glazing.
  base+=.023*exp(-sq(.298*(P.x+3.89)))*(.3+.7*smoothstep(.38,3.31,P.y));
  base+=.26*sunwall*(.84+.16*cos(P.z*3.575-P.y*4.29))*(1.04+rough.r*.98);
  base+=.042*spot(P.xz-vec2(3.94,-8.97),vec2(2.17,2.44));
  if(!ceil && !endWall){
    if(N.x<-.1)base+=.022;

    base+=.061*exp(-sq((P.y-3.184)*1.31))*smoothstep(.5,1.,N.x);
    base-=.043*spot(P.zy-vec2(-4.,2.02),vec2(2.17,2.0));
  }
  float seams=min(min(P.x+4.304,6.235-P.x),min(P.z+9.21,14.8-P.z));
  if(!ceil)seams=min(min(P.y,4.11-P.y),endWall?min(P.x+4.304,6.235-P.x):min(P.z+9.21,14.8-P.z));
  if(surface<1.5){

    if(ceil)seams=min(seams,sqrt(sq(max(0.,P.x-4.565))+sq(P.z+4.258))+.31);
    else if(!endWall)seams=min(seams,max(P.y-3.57,abs(P.z+4.258)));
    base-=.036*exp(-4.*seams)+.037*exp(-29.*seams);
    if(P.z<-4.31 && P.z>-6.2)base-=.094*exp(-abs(P.z+4.31)*1.42);
    if(P.z<-9.18&&endWall)base+=.097*spot(P.xy-vec2(4.16,1.43),vec2(2.93,1.99));
    if(!endWall&&N.x<-.5){
      base+=.18*spot(P.zy-vec2(-6.60,2.02),vec2(1.87,1.97));
      base-=.062*spot(P.zy-vec2(.45,3.37),vec2(2.42,.83));
    }
    if(!ceil&&endWall&&N.z<0.){
      base+=.081*spot(P.xy-vec2(-1.26,1.81),vec2(3.25,1.47));
    }
  }else if(panel){
    // The screws sit on the outside edges of unfilled drywall joints.
    float x=(P.x+4.148)/1.245;
    float line=abs(fract(x+.5)-.5)*1.245;
    float top=min(P.y,3.57-P.y);
    if(endWall){
      base+=.014*(hash(vec2(floor(x),1.474))-.5);
      base-=(.013+.016*clamp1(rough.r*2.+.5))*exp(-line*152.);
      base-=roughLine(line,.00092)*(.041+.053*clamp1(.5+t.g*3.63));
      vec2 screws=vec2(line-.032,abs(top-.035));
      float r=length(screws);
      base-=.31*(1.-smoothstep(.002,.003+fwidth(r),r));
      base+=.09*roughLine(r-.0066,.0009);
      base-=.12*exp(-max(.0,top)*350.);
      base-=.049*exp(-sq((P.y-.058)/.132))*(.55+2.9*rough.g);
      if(N.z<0.){
        base-=.05;
        // Raking shadows from the six small paper reliefs on the reverse.
        vec2 a=vec2(P.x+.395,P.y-1.594)+vec2(.013,.017);
        float strip=clamp(floor(a.x/.684)+.5,-2.5,2.5);
        a.x-=strip*.684;
        vec2 d=vec2(.141,.176);
        vec2 cell=(clamp(floor(a/d),vec2(-2.,-4.),vec2(1.,3.))+.5)*d;
        float edge=max(.0,boxd(a-cell,vec2(.061,.074)));
        base-=.31*exp(-edge*80.);
        base+=.145*spot(P.xy-vec2(-.4,1.97),vec2(2.65,1.52));
      }
    }else base*=.94;
  }
  // A skim of paint at the skirting, a ragged meeting of wall and slab.
  if(!ceil){
    float skirting=P.y-.018-.024*rough.r-.017*rough.g-.048*t.g;
    base+=.035*exp(-sq(skirting*83.));
    base-=.07*exp(-sq((skirting-.01)*126.))*(.27+2.*abs(rough.r));
  }
  base-=.045*exp(-P.y*3.27)+.165*exp(-P.y*92.);
  if(!ceil)base-=clamp1((-rough.g-.16)*3.4)*.22*exp(-P.y*10.);
  float blue=clamp1(1.-(P.x+4.3)*.26);
  if(base>.83)base=.83+.14*(1.-exp(-7.*(base-.83)));
  return vec3(base)*mix(vec3(1.025,1.,.987),vec3(1.004,1.,1.015),blue*.84);
}
vec3 support(vec3 P, vec3 N){
  vec2 g=abs(N.z)>.5?P.xy:P.zy;
  if(abs(N.y)>.5)g=P.xz;
  float c=.704+.067*dot(N,key)-.062*N.z-.049*N.x+.076*N.y;
  float pores=texture2D(paperMap,g*1.4).r-.5;
  c+=.108*pores-.036*exp(-P.y*5.);
  if(N.y>.5){
    float r=length(P.xz-vec2(2.11,.46));
    c-=.38*exp(-max(r-.097,.0)*57.)+.13*exp(-max(r-.084,.0)*13.);
  }else{
    float d=abs(abs(g.x-(abs(N.z)>.5?2.11:.46))-.19);
    float h=abs(abs(P.y-.5655)-.538);
    float screw=length(vec2(d,h));
    c-=.29*(1.-smoothstep(.002,.003+fwidth(screw),screw));
    c-=.078*exp(-280.*abs(P.y-1.11));
  }
  return vec3(1.025,1.,.988)*c;
}
void main(){
  vec3 P=pos,N=normalize(norm),V=normalize(cameraPosition-P),color;
  if(dot(N,V)<0.)N=-N;
  if(surface<.5)color=floorPaint(P,V);
  else if(surface<2.5)color=planePaint(P,N,V);
  else if(surface<3.5)color=support(P,N);
  else{
    float change=texture2D(paperMap,P.zy*.733).r-.5;
    float r=1.-clamp1(dot(N,V));
    color=vec3(.923,.935,.959)+change*.083+.026*r-.157*exp(-13.*min(abs(P.y-3.005),abs(P.y-3.974)));
  }
  gl_FragColor=vec4(dust(color),1.);
}`;
export function coating(kind) {
  return material(sheet,undefined,{surface:{value:kind}});
}
