import React from "react";
import Animated, { useAnimatedStyle, useAnimatedProps, useDerivedValue, useSharedValue, useAnimatedReaction, useFrameCallback, runOnJS, runOnUI, type SharedValue } from "react-native-reanimated";
import {G} from "react-native-svg";
import type {CarryGrip} from "../../islander/rig/character";
import type { Face, SceneEntity } from "../scene/types";
import { EntityArt, type CharacterRender } from "./EntityArt";
import { renderAnchors } from "./rigGeometry";
import { carryArticulation, carryDisplay, carryRigPivotY } from "./handFeel";
import type { Interaction } from "./useInteraction";
type GripBank={requested:SharedValue<boolean>;cursor:SharedValue<number>;active:SharedValue<boolean>;display:SharedValue<number>};
const AnimatedGroup=Animated.createAnimatedComponent(G);
function GripLayer({holding,selected,children}:{holding:SharedValue<boolean>;selected:boolean;children:React.ReactNode}){
  const props=useAnimatedProps(()=>({opacity:holding.value===selected?1:0}));
  return <AnimatedGroup testID={`carry-grip-${selected}`} animatedProps={props}>{children}</AnimatedGroup>;
}
function CarryFrame({
  entity,
  face = 0,
  display,
  bank,
  order,
  reduced,
  renderCharacter,
  frame,
}: {
  entity: SceneEntity;
  /** HD-01: 0 the plain carry, 1 the glance, 2 the smile. */
  face?: 0 | 1 | 2;
  display: SharedValue<number>;
  bank?:GripBank;
  order:number;
  reduced: boolean;
  renderCharacter?: CharacterRender;
  frame: { left: number; top: number; width: number; height: number };
}) {
  const code = face;
  const holding=useSharedValue(entity.children.length>0);
  // Only the next hidden canvas warms. A visible frame always gets its grip
  // immediately, including a pickup that interrupts the preparation.
  useAnimatedReaction(()=>bank?{requested:bank.requested.value,turn:bank.cursor.value,visible:bank.active.value && bank.display.value===code}
    :{requested:false,turn:-1,visible:false},next=>{
      if(next.turn===order || next.visible)holding.set(next.requested);
    },[bank,order,code,holding]);
  const carryGrip=React.useMemo<CarryGrip|undefined>(()=>bank?{renderLayer:(selected,children)=><GripLayer holding={holding} selected={selected}>{children}</GripLayer>}:undefined,[bank,holding]);
  const style = useAnimatedStyle(() => ({ opacity: display.value === code ? 1 : 0 }));
  const faceOverride: Face | undefined = face === 1 ? "surprised" : face === 2 ? "happy" : undefined;
  return (
    <Animated.View
      testID={`carry-face-${face}`}
      style={[
        {
          position: "absolute",
          left: frame.left,
          top: frame.top,
          transformOrigin: [-frame.left, -frame.top, 0],
        },
        style,
      ]}
    >
      <EntityArt
        entity={entity}
        carry
        carryGrip={carryGrip}
        reduced={reduced}
        renderCharacter={renderCharacter}
        tilt={0}
        limbLag={0}
        faceOverride={faceOverride}
      />
    </Animated.View>
  );
}
/**
 * Continuous UI-thread carry articulation: three lightweight expression layers (plain, glance,
 * smile) animated by the damped angular-momentum spring instead of a 15-frame binary flipbook.
 */
export function CarriedCharacter(props: {
  entity: SceneEntity;
  index: number;
  interaction: Interaction;
  reduced: boolean;
  renderCharacter?: CharacterRender;
}) {
  const { slots, clock } = props.interaction, { index, reduced } = props;
  const display = useDerivedValue<number>(() => carryDisplay(slots.value[index], clock.value, reduced).face);
  const held=props.entity.children.length>0,warmGrip=!!props.entity.character,id=props.entity.id;
  const frame = renderAnchors(warmGrip && props.entity.character?.slot === 1 ? { ...props.entity, children: [] } : props.entity, true, 0, 0).bounds;
  const requested=useSharedValue(held),cursor=useSharedValue(3),cycle=useSharedValue(0);
  const cycleRef=React.useRef(0);
  const active=useDerivedValue(()=>slots.value[index].id===id);
  const faces: readonly (0 | 1 | 2)[] = [0, 1, 2];
  const count=faces.length;
  const stopRef=React.useRef<(()=>void)|undefined>(undefined);
  const stopWarm=React.useCallback((key:number)=>{if(cycleRef.current===key)stopRef.current?.();},[]);
  const tick=React.useCallback(()=>{
    'worklet';
    if(cursor.value>=count)return;
    cursor.set(cursor.value+1);
    if(cursor.value>=count)runOnJS(stopWarm)(cycle.value);
  },[cursor,count,stopWarm,cycle]);
  const warming=useFrameCallback(tick,false);
  React.useLayoutEffect(()=>{stopRef.current=()=>warming.setActive(false);return()=>{stopRef.current=undefined;};},[warming]);
  React.useEffect(()=>{
    if(!warmGrip)return;
    const key=++cycleRef.current;
    runOnUI((next:boolean,key:number)=>{'worklet';cursor.set(0);requested.set(next);cycle.set(key);})(held,key);
    warming.setActive(true);
  },[held,warmGrip,requested,cursor,warming,count,cycle]);
  const bank=React.useMemo<GripBank|undefined>(()=>warmGrip?{requested,cursor,active,display}:undefined,[warmGrip,requested,cursor,active,display]);
  const articulatedStyle = useAnimatedStyle(() => {
    const a = carryArticulation(slots.value[index], clock.value, reduced);
    return {
      opacity: 1,
      transformOrigin: [0, carryRigPivotY(frame.top), 0],
      transform: [
        { rotate: `${a.counterTiltDeg}deg` },
        { skewX: `${a.skewDeg}deg` },
        { scaleX: a.scaleX },
        { scaleY: a.scaleY },
      ],
    };
  });
  return (
    <Animated.View testID="carry-continuous-rig" pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0 }, articulatedStyle]}>
      {faces.map((face, i) => (
        <CarryFrame
          key={face}
          face={face}
          bank={bank}
          order={i}
          display={display}
          entity={props.entity}
          reduced={reduced}
          renderCharacter={props.renderCharacter}
          frame={frame}
        />
      ))}
    </Animated.View>
  );
}
