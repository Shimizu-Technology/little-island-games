import { additionalArt } from '../learn/generated/art';
import { learnIds, type LearnId } from '../learn/types';
import React from "react";
import { View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from "react-native-svg";
import {
  WordGameArt,
  hasWordArt,
  ArcadeArt,
  hasArcadeArt,
  GameHallArt,
  hasGameHallArt,
  IllustratedArt,
  PUZZLE_TILE_ART,
  hasLearnSubjectArt,
  LearnSubjectArt,
  type LearnSubjectId,
} from "../art/illustrated";
import type { ShelfId } from "../learn/home";
import { arcadeShelfArt } from "../arcade/Art";

// Original activity silhouettes. Keep one 100-unit canvas and a 3-unit outline:
// tiny shelf tiles and large lobby tiles must tell the same story.
const ink = "#254D49", cream = "#FFF9E9", coral = "#DC8062", gold = "#E8B958", blue = "#599CB4", green = "#6B9D70", purple = "#9679B7";
export type IslandIconId = "reading" | "numbers" | "science" | "thinking" | "coding" | "classic" | "arcade" | "explore";
type IconId = ShelfId | "explore" | "word-hunt" | "anagrams";
const surfaces: Partial<Record<IconId, string>> = {
  "tic-tac-toe": "#DFECF7", "word-rescue": "#F8DFD0", memory: "#EDE2F5", checkers: "#DCECD7", maze: "#F6E8BF", numbers: "#D5EDEE",
  "go-fish": "#D6EAF2", "crazy-eights": "#F6E7BE", racer: "#DFEBCB", "island-mystery": "#E8E6C7", "word-imposter": "#E7DDF2", explore: "#DAEAF1",
  "coconut-drop": "#E9E9C6", "fishing-nets": "#D5E9E9", "hidden-canoes": "#D7EAF4", "shell-pits": "#F3E0C4", "reef-sweep": "#E6DFF0",
  "reef-race": "#CFE9E4", "island-market": "#F4E2B7", "sound-boat": "#E0E9F4", "turtle-tales": "#DFEBCD", "which-one": "#F5DFD2", "tide-pool": "#D2E9EE", "float-sink": "#DBEAF4", "crab-commands": "#F3DECE", "hafa-adai": "#E5E8CC", "shell-math": "#F4E4CB", "number-hop": "#E6E6C8", "quick-practice": "#E8DFF0",
  "reef-builder": "#CDE8E2", "shell-song": "#E9DFF4", "rail-parade": "#DFE8C9", "crab-crossing": "#D4E8EA", "palm-patrol": "#E2EAC5", "beach-ball": "#CEE7ED", "fruit-bat-flight": "#DDDDF1", "lagoon-run": "#D6E9E1", "canoe-cargo": "#F3E0C1",
  "beep-bot": "#E2EAF8", "turtle-draw": "#E3F0E8", "tide-logic": "#DDF1EE", "code-lab": "#E9E5F7", "pattern-path": "#E6F0EC", "shape-shift": "#E6F0EC", "logic-lagoon": "#E6F0EC", "weather-watch": "#E6F0EC", "food-web": "#E6F0EC", "space-station": "#E6F0EC", "times-tide": "#D7ECE8", "fraction-feast": "#F5E7CC", "treasure-algebra": "#D9E9EC", "letter-lagoon": "#E6F0EC", "word-workshop": "#E6F0EC", "story-studio": "#E6F0EC",
  "island-colors": "#FFE8DF", "reef-sounds": "#E2F4EA", "splash-count": "#FFF0D2",
};
function Line({ d, color = ink, width = 3 }: { d: string; color?: string; width?: number }) { return <Path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>; }
function Letter({ x, y, children, color = ink, size = 20 }: { x: number; y: number; children: React.ReactNode; color?: string; size?: number }) { return <SvgText x={x} y={y} fill={color} fontSize={size} fontWeight="800" fontFamily="Arial" textAnchor="middle" stroke="none">{children}</SvgText>; }
function Arrow({ d }: { d: string }) { return <Path d={d} fill="none" stroke={ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"/>; }
function ShellGlyph({ x, y, scale = 1, color = coral }: { x: number; y: number; scale?: number; color?: string }) { return <G transform={`translate(${x} ${y}) scale(${scale})`}><Path d="M-14 5Q-22-7-12-12Q-8-21 0-15Q8-21 12-12Q22-7 14 5L7 16H-7Z" fill={color}/><Line d="M0-10V10M-10-6L-4 10M10-6L4 10" color={cream} width={2}/><Path d="M-8 15H8" strokeWidth={4}/></G>; }
function Bird({ x, y, scale = 1, color = "#A67B52" }: { x: number; y: number; scale?: number; color?: string }) { return <G transform={`translate(${x} ${y}) scale(${scale})`}><Path d="M-17 3L-25-7L-10-4" fill={color}/><Ellipse cx={0} cy={6} rx={17} ry={13} fill={color}/><Circle cx={12} cy={-8} r={11} fill={color}/><Path d="M22-10L33-5L22-2" fill={gold}/><Circle cx={14} cy={-10} r={2.5} fill={ink} stroke="none"/><Line d="M-6 18L-8 27M6 18L8 27" width={3}/><Path d="M-8 3Q-1 16 9 7" fill={gold} strokeWidth={2}/></G>; }
function Crab({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) { return <G transform={`translate(${x} ${y}) scale(${scale})`}><Line d="M-16 4L-26 12M-15 11L-23 22M16 4L26 12M15 11L23 22M-16-1L-27-13M16-1L27-13" width={4}/><Path d="M-30-21L-29-9L-20-17M30-21L29-9L20-17" fill={coral}/><Ellipse cy={5} rx={19} ry={13} fill={coral}/><Line d="M-8-7V-14M8-7V-14" width={4}/><Circle cx={-8} cy={-15} r={3} fill={cream}/><Circle cx={8} cy={-15} r={3} fill={cream}/><Path d="M-5 8Q0 12 5 8" fill="none" strokeWidth={2}/></G>; }
function Turtle({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) { return <G transform={`translate(${x} ${y}) scale(${scale})`}><Path d="M-11-8L-21-16L-21-2M11-8L21-16L21-2M-11 10L-19 19L-8 19M11 10L19 19L8 19" fill={green}/><Circle cy={-20} r={8} fill={green}/><Ellipse cy={1} rx={15} ry={19} fill={green}/><Path d="M0-12L9-5L8 9L0 15L-8 9L-9-5Z" fill="#C5D99A" strokeWidth={2}/></G>; }
function Fish({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) { return <G transform={`translate(${x} ${y}) scale(${scale})`}><Path d="M12 0L26-12V12Z" fill={coral}/><Ellipse rx={19} ry={13} fill={gold}/><Circle cx={-9} cy={-3} r={3} fill={ink} stroke="none"/><Path d="M4-10Q-3 0 4 10" fill="none" stroke={cream} strokeWidth={4}/></G>; }
function Book() { return <><Path d="M16 25Q32 19 50 28Q68 19 84 25V76Q67 70 50 79Q33 70 16 76Z" fill={cream}/><Line d="M50 28V78M24 35H40M24 43H39M60 35H76M60 43H76"/><Path d="M25 61L30 51L35 61Z" fill={coral}/><Circle cx={68} cy={60} r={7} fill={gold}/></>; }
function Grid({ count = 3 }: { count?: number }) { return <><Rect x={19} y={19} width={62} height={62} rx={5} fill={cream}/>{Array.from({length: count-1},(_,i)=><Line key={i} d={`M${19+(i+1)*62/count} 20V80M20 ${19+(i+1)*62/count}H80`} color="#83AAA0" width={2}/>)}</>; }
function Card({ x, y, children, color = cream, turn = 0 }: { x: number; y: number; children?: React.ReactNode; color?: string; turn?: number }) { return <G transform={`translate(${x} ${y}) rotate(${turn})`}><Rect x={-19} y={-27} width={38} height={54} rx={6} fill={color}/>{children}</G>; }
function Mango({ x, y }: { x: number; y: number }) { return <G transform={`translate(${x} ${y})`}><Path d="M0-10Q17-16 13 2Q6 18-5 8Q-13-3 0-10Z" fill={gold}/><Path d="M3-10Q4-20 13-15" fill={green}/></G>; }
function Coconut({ x, y, r = 10 }: { x: number; y: number; r?: number }) { return <G><Circle cx={x} cy={y} r={r} fill="#A47A50"/><Circle cx={x-3} cy={y-2} r={1.5} fill={ink} stroke="none"/><Circle cx={x+3} cy={y-2} r={1.5} fill={ink} stroke="none"/><Circle cx={x} cy={y+3} r={1.5} fill={ink} stroke="none"/></G>; }
function Runner() { return <><Circle cx={49} cy={36} r={8} fill={gold}/><Line d="M48 47L43 62L60 72M46 51L62 55L68 46M43 61L28 72M44 53L32 56" color={coral} width={7}/></>; }
function Blocks({ falling = false }: { falling?: boolean }) { return <>{falling && <><Arrow d="M64 21V35M58 29L64 35L70 29"/><Rect x={24} y={18} width={17} height={17} rx={3} fill={gold}/><Rect x={24} y={35} width={17} height={17} rx={3} fill={gold}/></>}{[[21,64,coral],[40,64,coral],[59,64,blue],[59,45,blue],...(!falling?[[21,45,coral],[40,45,green],[40,26,green]]:[])].map(([x,y,c],i)=><Rect key={i} x={x} y={y} width={17} height={17} rx={3} fill={c as string}/>)}</>; }
function Scene({ id }: { id: IconId }): React.ReactElement {
  switch (id) {
    case "tic-tac-toe": return <><Grid/><Line d="M26 27L34 35M34 27L26 35M47 48L55 56M55 48L47 56M67 68L75 76M75 68L67 76" color={coral} width={4}/><Circle cx={70} cy={31} r={6} fill="none" stroke={blue} strokeWidth={4}/><Circle cx={31} cy={51} r={6} fill="none" stroke={blue} strokeWidth={4}/><Line d="M23 23L78 78" color={green} width={3}/></>;
    case "word-rescue": return <><Line d="M21 64V21H60V30" width={4}/><Circle cx={60} cy={39} r={8} fill={cream}/><Line d="M60 47V61M60 51L49 57M60 51L71 57"/><Rect x={15} y={69} width={70} height={17} rx={4} fill={cream}/><Letter x={31} y={83} size={16}>C</Letter><Line d="M45 82H55"/><Letter x={70} y={83} size={16}>T</Letter></>;
    case "memory": return <><Card x={30} y={48} color={cream} turn={-12}><ShellGlyph x={0} y={0} scale={.72}/></Card><Card x={67} y={50} turn={10}><ShellGlyph x={0} y={0} scale={.72}/></Card><Path d="M25 83Q49 96 73 83" fill="none" stroke={green}/></>;
    case "checkers": return <><Grid count={4}/>{[[19,19],[50,19],[35,35],[66,35],[19,50],[50,50],[35,66],[66,66]].map(([x,y],i)=><Rect key={i} x={x} y={y} width={15.5} height={15.5} fill={green} stroke="none"/>)}<Circle cx={42} cy={58} r={10} fill={coral}/><Circle cx={73} cy={27} r={10} fill={gold}/><Arrow d="M43 50L59 34M49 34H59V44"/></>;
    case "maze": return <><Rect x={17} y={17} width={66} height={66} rx={6} fill={cream}/><Line d="M17 39H40V60H61M61 17V39H83M17 61H29M61 61V83" color={green} width={5}/><Line d="M27 73H49V28H72V52" color={gold} width={5}/><Path d="M69 57V76M70 58L84 63L70 68" fill={coral}/></>;
    case "numbers": return <><Rect x={22} y={18} width={39} height={36} rx={7} fill={cream}/>{[[33,29],[49,29],[33,43],[49,43]].map(([x,y],i)=><Circle key={i} cx={x} cy={y} r={3} fill={ink} stroke="none"/>)}{[2,4,6].map((n,i)=><G key={n}><Rect x={16+i*24} y={64} width={21} height={21} rx={4} fill={i===1?green:gold}/><Letter x={26+i*24} y={80} size={16}>{n}</Letter></G>)}<Arrow d="M72 28V53M65 46L72 53L79 46"/></>;
    case "go-fish": return <><Card x={31} y={51} turn={-12}><Fish x={0} y={0} scale={.6}/></Card><Card x={67} y={47} turn={10}><Fish x={0} y={0} scale={.6}/></Card></>;
    case "crazy-eights": return <><Card x={31} y={52} turn={-14} color={coral}><Path d="M0-10L10 0L0 10L-10 0Z" fill={cream}/></Card><Card x={66} y={47} turn={10}><Letter x={0} y={11} color={coral} size={35}>8</Letter></Card></>;
    case "racer": return <><Path d="M13 80L29 64L42 72L69 49L87 57V87H13Z" fill={green}/><Path d="M75 18V50M76 19L89 24L76 31" fill={coral}/><Runner/></>;
    case "island-mystery": return <><Rect x={16} y={47} width={51} height={34} rx={6} fill={gold}/><Line d="M27 46V34Q41 18 55 34V46M18 59H65"/><Circle cx={62} cy={36} r={18} fill={cream}/><Line d="M75 50L85 62" width={7}/><Letter x={62} y={44} size={24}>?</Letter></>;
    case "word-imposter": return <><Path d="M17 22H76V62H49L31 76V62H17Z" fill={cream}/><Letter x={47} y={51} size={25}>?</Letter><Circle cx={71} cy={70} r={14} fill={purple}/><Path d="M60 66H82V74H60Z" fill={ink}/><Circle cx={66} cy={70} r={2} fill={cream} stroke="none"/><Circle cx={76} cy={70} r={2} fill={cream} stroke="none"/></>;
    case "coconut-drop": return <><Arrow d="M50 15V29M44 23L50 29L56 23"/><Rect x={16} y={34} width={68} height={49} rx={5} fill={green}/>{[0,1,2,3].map(i=><G key={i}><Circle cx={26+i*16} cy={47} r={5} fill={cream}/><Circle cx={26+i*16} cy={64} r={6} fill={gold}/></G>)}<Line d="M22 64H78" color={coral} width={3}/></>;
    case "fishing-nets": return <><Rect x={22} y={22} width={56} height={56} rx={3} fill={cream}/><Path d="M23 23H51V51H23Z" fill={blue}/><Line d="M22 50H78M50 22V78"/>{[22,50,78].flatMap(x=>[22,50,78].map(y=><Circle key={`${x}-${y}`} cx={x} cy={y} r={4} fill={ink}/>))}<Fish x={36} y={37} scale={.45}/></>;
    case "hidden-canoes": return <><Grid/><Path d="M25 45Q50 59 76 45L66 64H36Z" fill={gold}/><Line d="M57 31L41 71" color={coral} width={4}/><Circle cx={69} cy={30} r={8} fill="none" stroke={coral}/><Line d="M69 18V23M69 37V42M57 30H62M76 30H81" color={coral}/></>;
    case "shell-pits": return <><Rect x={13} y={24} width={74} height={53} rx={18} fill="#C99664"/>{[31,50,69].flatMap(x=>[39,62].map(y=><G key={`${x}-${y}`}><Ellipse cx={x} cy={y} rx={8} ry={9} fill={cream}/><Circle cx={x-2} cy={y-2} r={2} fill={coral} stroke="none"/><Circle cx={x+2} cy={y+2} r={2} fill={purple} stroke="none"/></G>))}</>;
    case "reef-sweep": return <><Grid/><Letter x={30} y={58} color={blue}>1</Letter><Letter x={51} y={37} color={green}>2</Letter><Circle cx={51} cy={70} r={7} fill={cream}/><G transform="translate(70 49)"><Path d="M0-13L3-7L10-10L8-3L14 0L8 4L10 11L3 8L0 14L-4 8L-11 10L-8 3L-14 0L-8-4L-10-11L-3-8Z" fill={purple}/><Circle r={7} fill={purple}/></G></>;
    case "reef-race": return <><Path d="M19 76Q10 48 32 50Q63 59 72 24" fill="none" stroke={cream} strokeWidth={18}/>{[[22,73],[27,51],[52,51],[68,34]].map(([x,y],i)=><Circle key={i} cx={x} cy={y} r={7} fill={i===3?gold:blue}/>)}<Turtle x={33} y={65} scale={.66}/><Path d="M76 15V39M77 16L89 22L77 28" fill={coral}/></>;
    case "island-market": return <><Path d="M21 51H80L73 81H28Z" fill={coral}/><Line d="M32 50L43 30M69 50L58 30M37 61V72M50 61V72M63 61V72"/><Mango x={35} y={40}/><Mango x={61} y={34}/><Letter x={22} y={27} size={20}>3</Letter><Arrow d="M78 24V42M72 36L78 42L84 36"/></>;
    case "sound-boat": return <><Path d="M16 62Q50 77 84 62L72 81H28Z" fill={coral}/>{['C','A','T'].map((l,i)=><G key={l}><Rect x={19+i*22} y={35} width={20} height={24} rx={4} fill={cream}/><Letter x={29+i*22} y={53} size={17}>{l}</Letter></G>)}<Line d="M17 87Q29 80 42 87T68 87T85 87" color={blue}/><Arrow d="M47 16V28M41 22L47 28L53 22"/></>;
    case "turtle-tales": return <><Book/><G transform="translate(3 5)"><Turtle x={66} y={51} scale={.6}/></G><Line d="M24 53H40M24 61H38" color={blue} width={2}/></>;
    case "which-one": return <><Rect x={18} y={17} width={64} height={23} rx={5} fill={cream}/><Line d="M27 26H73M31 33H64" color={blue} width={3}/><Rect x={17} y={49} width={29} height={32} rx={5} fill={cream}/><Rect x={54} y={49} width={29} height={32} rx={5} fill={cream}/><Circle cx={31} cy={64} r={8} fill={coral}/><Path d="M59 73L69 55L79 73Z" fill={gold}/><Path d="M63 83L69 89L82 76" stroke={green} strokeWidth={5} fill="none"/></>;
    case "letter-lagoon": return <>
      <Ellipse cx={50} cy={76} rx={36} ry={12} fill={blue}/>
      <Path d="M14 79Q26 73 38 79T62 79T86 79" fill="none" stroke={cream} strokeWidth={2}/>
      <Path d="M26 62Q14 40 29 25Q45 10 62 26Q77 40 66 60L77 68L59 65Q42 78 26 62Z" fill={green}/>
      <Circle cx={35} cy={32} r={2.5} fill={ink} stroke="none"/><Circle cx={55} cy={32} r={2.5} fill={ink} stroke="none"/>
      <Line d="M41 38Q45 42 49 38" width={2}/><Letter x={45} y={61} color={cream} size={25}>A</Letter>
      <Path d="M77 58V35M77 43L69 36M77 40L85 32" fill="none" stroke={green} strokeWidth={3}/>
    </>;
    case "word-workshop": return <>
      <Path d="M15 64H85V73H15Z" fill="#B58A5D"/><Line d="M24 74V86M76 74V86" width={5}/>
      <Path d="M18 34H43V43H50V51H43V60H18Z" fill={gold}/>
      <Path d="M82 34H57V43H50V51H57V60H82Z" fill={coral}/>
      <Letter x={30} y={53} size={12}>sun</Letter><Letter x={69} y={53} size={12}>fish</Letter>
      <Line d="M42 22L48 26M58 22L52 26M50 13V21" color={blue} width={2}/>
    </>;
    case "story-studio": return <>
      <G transform="translate(19 20) rotate(-12)"><Rect x={0} y={0} width={27} height={31} rx={4} fill={coral}/><Circle cx={18} cy={9} r={4} fill={gold} stroke="none"/><Path d="M4 25L11 14L17 21L22 16" fill="none" stroke={cream} strokeWidth={2}/></G>
      <G transform="translate(59 14) rotate(12)"><Rect x={0} y={0} width={27} height={31} rx={4} fill={blue}/><Path d="M5 22Q13 11 21 22M13 10V25" fill="none" stroke={cream} strokeWidth={2}/></G>
      <Path d="M14 49Q32 41 50 51Q68 41 86 49V83Q68 75 50 85Q32 75 14 83Z" fill={cream}/>
      <Line d="M50 51V84M22 59H40M22 67H38M60 59H78M60 67H76" width={2}/>
      <Path d="M66 45V58L71 54L76 58V44" fill={coral} strokeWidth={2}/>
    </>;
    case "pattern-path": return <><Path d="M19 75Q83 88 79 57Q76 38 35 44Q12 45 27 22Q39 11 75 23" fill="none" stroke={cream} strokeWidth={13} strokeLinecap="round"/>{[[21,74,coral],[45,77,green],[70,69,coral],[69,46,green],[39,43,coral],[28,24,gold]].map(([x,y,c],i)=><G key={i}><Circle cx={x as number} cy={y as number} r={8} fill={c as string}/>{i%2===0?<Circle cx={x as number} cy={y as number} r={3} fill={cream} stroke="none"/>:<Path d={`M${x} ${Number(y)-4}l4 7h-8Z`} fill={cream} stroke="none"/>}</G>)}<Crab x={76} y={23} scale={.34}/></>;
    case "shape-shift": return <><Path d="M14 67H87L74 81H28Z" fill={blue}/><Path d="M48 58V20L27 58Z" fill={cream}/><Path d="M53 27V58H75Z" fill={gold}/><Line d="M21 86Q32 81 43 86T65 86T83 86" color={blue} width={2}/><Path d="M19 24L28 19L34 25L27 30Z" fill={coral}/><Arrow d="M38 26L44 32M39 33L44 32L44 27"/></>;
    case "logic-lagoon": return <><Rect x={17} y={17} width={66} height={66} rx={6} fill={cream}/><Line d="M50 18V82M18 50H82" color={blue} width={2}/><ShellGlyph x={33} y={33} scale={.46}/><Fish x={67} y={33} scale={.43}/><Path d="M33 58L36 65L43 65L38 70L40 78L33 73L26 78L28 70L23 65L30 65Z" fill={gold}/><Crab x={67} y={68} scale={.38}/></>;
    case "weather-watch": return <><Circle cx={31} cy={31} r={14} fill={gold}/><Line d="M31 10V6M10 31H6M16 16L12 12M46 16L50 12" color={gold}/><Path d="M41 53a12 12 0 0 1 2-24 15 15 0 0 1 27 5 10 10 0 0 1 2 19Z" fill={cream}/><Line d="M48 64L44 73M62 64L58 73" color={blue}/><Rect x={75} y={53} width={11} height={31} rx={3} fill={cream}/><Path d="M76 70H85V82H76Z" fill={blue} stroke="none"/><Line d="M75 63H79M75 69H79M75 75H79" width={1.5}/></>;
    case "food-web": return <><Path d="M24 82V52M24 69Q10 66 13 54M24 62Q38 56 34 45" fill="none" stroke={green} strokeWidth={6}/><Fish x={67} y={38} scale={.65}/><Fish x={66} y={75} scale={.5}/><Arrow d="M37 59L48 44M39 45L48 44L48 53"/><Arrow d="M37 69L49 75M43 68L49 75L41 79"/></>;
    case "space-station": return <><Circle cx={51} cy={51} r={18} fill={blue}/><Path d="M42 39L51 35L58 46L49 53L39 48M56 58L66 53L65 64L57 69Z" fill={green} stroke="none"/><Ellipse cx={51} cy={51} rx={38} ry={25} rotation={-30} origin="51,51" fill="none" stroke={cream} strokeWidth={4}/><Circle cx={78} cy={25} r={10} fill={gold}/><Circle cx={22} cy={76} r={8} fill={cream}/><Circle cx={20} cy={74} r={2} fill="#9AAFB9" stroke="none"/></>;
    case "times-tide": return <><Letter x={50} y={32} size={20}>2 × 2</Letter><Ellipse cx={30} cy={66} rx={22} ry={18} fill={blue}/><Ellipse cx={70} cy={66} rx={22} ry={18} fill={blue}/><Fish x={23} y={61} scale={.34}/><Fish x={37} y={72} scale={.34}/><Fish x={63} y={61} scale={.34}/><Fish x={77} y={72} scale={.34}/><Line d="M12 85Q30 91 48 85T88 85" color={cream} width={2}/></>;
    case "fraction-feast": return <><Circle cx={43} cy={50} r={29} fill={cream}/><Path d="M43 50V21A29 29 0 0 1 43 79Z" fill={coral}/><Line d="M43 21V79" width={3}/><Circle cx={43} cy={50} r={29} fill="none" stroke={ink} strokeWidth={3}/><Letter x={77} y={51} size={20}>1</Letter><Line d="M66 57H87" width={2}/><Letter x={77} y={78} size={20}>2</Letter></>;
    case "treasure-algebra": return <><Circle cx={68} cy={25} r={10} fill={gold}/><Path d="M11 51Q23 46 35 51T59 51T87 51" fill="none" stroke={blue} strokeWidth={5}/><Path d="M12 55H88V84H12Z" fill={blue} opacity={.25} stroke="none"/><Line d="M29 18V82M22 32H36M22 51H36M22 70H36" width={2.5}/><Circle cx={29} cy={33} r={7} fill={coral}/><Rect x={50} y={60} width={31} height={23} rx={4} fill={gold}/><Path d="M50 60Q65 47 81 60" fill={coral}/><Letter x={65} y={78} size={17}>x</Letter></>;
    case "tide-pool": return <><Ellipse cx={50} cy={62} rx={34} ry={22} fill={blue}/><Path d="M27 72V44M27 58L18 51M27 53L35 44" stroke={coral} strokeWidth={7} fill="none" strokeLinecap="round"/><Fish x={60} y={61} scale={.66}/><Circle cx={68} cy={35} r={4} fill={cream}/><Letter x={44} y={35} size={26}>?</Letter></>;
    case "float-sink": return <><Rect x={16} y={24} width={68} height={58} rx={8} fill={cream}/><Path d="M17 47Q28 41 40 47T62 47T83 47V74Q83 81 75 81H24Q17 81 17 74Z" fill={blue} stroke="none"/><Line d="M17 47Q28 41 40 47T62 47T83 47" color={ink}/><Path d="M25 42Q16 23 43 27Q45 41 25 42Z" fill={green}/><Path d="M59 69L65 59L76 62L78 74H59Z" fill="#948D9A"/><Arrow d="M58 28V46M52 40L58 46L64 40"/></>;
    case "crab-commands": return <><Grid/><Line d="M29 71H51V30H70" color={gold} width={7}/><Arrow d="M64 24L71 30L64 36"/><Crab x={29} y={66} scale={.52}/><Path d="M68 58L82 68L68 78Z" fill={green}/></>;
    case "beep-bot": return <><Grid count={4}/><Line d="M33 68H51V49H69" color={gold} width={6}/><ShellGlyph x={69} y={33} scale={.56}/><Rect x={20} y={56} width={27} height={25} rx={7} fill="#8EADE4"/><Line d="M33.5 56V49" width={2}/><Circle cx={33.5} cy={46} r={3} fill={coral}/><Circle cx={28} cy={66} r={2} fill={ink}/><Circle cx={39} cy={66} r={2} fill={ink}/><Path d="M28 73Q33.5 78 39 73" fill="none" stroke={ink} strokeWidth={2}/></>;
    case "turtle-draw": return <><Rect x={15} y={15} width={70} height={70} rx={8} fill={cream}/><Line d="M29 66V35H64V66H29" color={blue} width={4}/><Arrow d="M70 27Q78 33 74 42M69 38L74 42L79 39"/><Turtle x={68} y={68} scale={.53}/></>;
    case "hafa-adai": return <><Path d="M15 66Q50 54 85 66V83H15Z" fill={green}/><Path d="M20 19H79V51H46L32 62V51H20Z" fill={cream}/><Letter x={49} y={42} color={coral} size={22}>Aa</Letter><Mango x={61} y={71}/><ShellGlyph x={32} y={75} scale={.5}/></>;
    case "shell-math": return <><ShellGlyph x={28} y={36} scale={.65}/><ShellGlyph x={72} y={36} scale={.65} color={blue}/><Line d="M45 35H55M50 30V40" width={4}/><Arrow d="M30 58L45 71M70 58L55 71"/><ShellGlyph x={40} y={76} scale={.48}/><ShellGlyph x={60} y={76} scale={.48} color={blue}/></>;
    case "number-hop": return <><Line d="M15 76H85" width={4}/>{[2,3,4].map((n,i)=><G key={n}><Line d={`M${24+i*26} 70V81`}/><Letter x={24+i*26} y={65} size={19}>{n}</Letter></G>)}<Arrow d="M23 46Q50 6 77 45M65 42L77 45L78 33"/><Circle cx={24} cy={76} r={6} fill={coral}/><Circle cx={76} cy={76} r={6} fill={gold}/></>;
    case "quick-practice": return <><Rect x={19} y={16} width={62} height={70} rx={8} fill={cream}/><Letter x={50} y={43} size={22}>2+1</Letter><Line d="M31 51H68" color={purple}/><Letter x={41} y={74} size={24}>3</Letter><Path d="M58 69L64 75L75 61" fill="none" stroke={green} strokeWidth={5}/></>;
    case "reef-builder": return <><Grid count={4}/><Blocks/><Path d="M27 60V48M27 54L21 50M46 42V27M46 34L52 29M65 60V49" stroke={cream} strokeWidth={2.5} fill="none" strokeLinecap="round"/></>;
    case "shell-song": return <><Circle cx={37} cy={58} r={26} fill="#FFF0C1" stroke="none"/><ShellGlyph x={37} y={60} scale={1.15}/><ShellGlyph x={73} y={73} scale={.6} color={blue}/><Path d="M63 48V22L83 18V43" fill="none" stroke={ink} strokeWidth={4}/><Ellipse cx={58} cy={49} rx={7} ry={5} fill={purple}/><Ellipse cx={78} cy={44} rx={7} ry={5} fill={purple}/><Line d="M17 24L20 30M34 18V25M45 25L50 20" color={gold} width={4}/></>;
    case "rail-parade": return <><Path d="M17 75Q37 93 81 73" stroke={green} strokeWidth={4} fill="none"/><Bird x={62} y={39} scale={.85}/><Bird x={37} y={66} scale={.46} color={gold}/><Bird x={18} y={70} scale={.38} color={gold}/></>;
    case "crab-crossing": return <><Path d="M13 19H87V43H13Z" fill={blue} stroke="none"/><Rect x={31} y={24} width={45} height={12} rx={6} fill="#B58A5D"/><Line d="M43 28H63" color={cream} width={2}/><Path d="M13 50H87V70H13Z" fill="#6C7D79" stroke="none"/><Line d="M18 60H28M43 60H54M71 60H82" color={cream}/><Crab x={46} y={76} scale={.56}/><Arrow d="M20 42V29M15 34L20 29L25 34"/></>;
    case "palm-patrol": return <><Path d="M22 82L26 28M26 29Q14 12 12 33M26 29Q44 13 44 32" fill={green} strokeWidth={5}/>{[51,74].map(x=><G key={x}><Ellipse cx={x} cy={29} rx={7} ry={10} fill={purple}/><Line d={`M${x} 21V38M${x-12} 23L${x-6} 28M${x+12} 23L${x+6} 28M${x-12} 36L${x-6} 32M${x+12} 36L${x+6} 32`} width={2}/></G>)}<Arrow d="M63 62V46M58 51L63 46L68 51"/><Coconut x={61} y={77} r={12}/><Path d="M47 85L51 91M75 85L71 91" fill="none" strokeWidth={4}/></>;
    case "beach-ball": return <><Rect x={17} y={16} width={66} height={69} rx={9} fill={blue}/><Path d="M20 50H80" stroke={cream} strokeWidth={2} strokeDasharray="5 5"/><Rect x={25} y={23} width={29} height={8} rx={4} fill={coral}/><Rect x={49} y={71} width={27} height={8} rx={4} fill={gold}/><Circle cx={56} cy={49} r={8} fill={cream}/><Line d="M42 59L49 55M34 64L37 62" color={cream}/></>;
    case "fruit-bat-flight": return <><Path d="M20 14V39M20 72V88M80 14V31M80 64V88" stroke="#A77E54" strokeWidth={10}/><Path d="M11 21L20 15L31 21M70 20L80 14L89 20" fill={green}/><Path d="M49 44Q29 26 27 60L42 54L50 65L58 54L73 60Q71 26 51 44Z" fill={purple}/><Path d="M43 43L42 33L49 38L56 33L57 43" fill={coral}/><Circle cx={50} cy={45} r={9} fill={coral}/><Circle cx={46} cy={44} r={2} fill={ink} stroke="none"/><Circle cx={54} cy={44} r={2} fill={ink} stroke="none"/></>;
    case "lagoon-run": return <><Path d="M32 16H68L87 87H13Z" fill="#78ACAA"/><Line d="M43 20L35 87M57 20L65 87" color={cream} width={2}/><Runner/><Coconut x={66} y={34} r={9}/><Arrow d="M23 54L17 44L29 42"/></>;
    case "canoe-cargo": return <><Blocks falling/><Path d="M15 85Q28 91 43 85L37 93H22Z" fill="#A77D52" strokeWidth={2}/><Line d="M31 82L25 93" color={coral} width={2}/></>;
    case "tide-logic": return <><Path d="M15 42H85V51H15Z" fill="#B88A59"/><Path d="M50 50V65M50 65L29 83M50 65L72 83" stroke={ink} strokeWidth={5} fill="none"/><Path d="M13 77H35V87H13ZM65 77H87V87H65Z" fill={blue}/><Fish x={30} y={32} scale={.57}/><ShellGlyph x={65} y={31} scale={.55}/><Circle cx={50} cy={23} r={8} fill={gold}/><Letter x={50} y={27} size={14}>♪</Letter><Arrow d="M49 48L32 68"/></>;
    case "code-lab": return <><Rect x={12} y={17} width={59} height={55} rx={7} fill="#5C5BA0"/><Line d="M22 31L31 39L22 47M39 47H56" color={cream} width={4}/><Rect x={60} y={51} width={25} height={27} rx={6} fill={gold}/><Circle cx={67} cy={61} r={2.5} fill={ink}/><Circle cx={78} cy={61} r={2.5} fill={ink}/><Line d="M65 69Q72 74 80 69" color={ink} width={2}/><Line d="M19 79H53" color={green} width={5}/></>;
    case "island-colors": return <><Circle cx={33} cy={35} r={15} fill={coral}/><Path d="M67 19L72 30L84 32L75 40L78 52L67 46L56 52L59 40L50 32L62 30Z" fill={gold}/><Path d="M22 79L36 55L50 79Z" fill={blue}/><Rect x={56} y={56} width={24} height={24} rx={5} fill={green}/></>;
    case "reef-sounds": return <><Ellipse cx={48} cy={65} rx={24} ry={17} fill={gold}/><Circle cx={37} cy={41} r={14} fill={gold}/><Path d="M23 42L14 46L25 49Z" fill={coral}/><Circle cx={33} cy={38} r={2.5} fill={ink} stroke="none"/><Line d="M67 25Q76 32 67 40M75 20Q87 32 75 45" color={blue} width={3.5}/></>;
    case "splash-count": return <><Path d="M12 75Q31 67 50 75T88 75V86H12Z" fill={blue} stroke="none"/><ShellGlyph x={34} y={53} scale={.85}/><Path d="M68 25L72 36L84 38L75 46L78 58L68 52L58 58L61 46L52 38L64 36Z" fill={gold}/><Letter x={50} y={84} color={cream} size={18}>1·2·3</Letter></>;
    case "explore": return <><Circle cx={50} cy={50} r={31} fill={blue}/><Path d="M25 31L43 24L50 38L39 51L21 44M54 52L72 40L80 58L64 78L58 66Z" fill={green}/><Ellipse cx={50} cy={50} rx={15} ry={31} fill="none" stroke={cream} strokeWidth={2}/><Line d="M20 50H80" color={cream} width={2}/></>;
    default: return <><Rect x={22} y={22} width={56} height={56} rx={12} fill={cream}/><Letter x={50} y={60} size={26}>?</Letter></>;
  }
}
function Tile({ size, surface, children }: { size: number; surface: string; children: React.ReactNode }) { return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Rect x={3} y={3} width={94} height={94} rx={23} fill={surface} stroke={ink} strokeWidth={3}/><G stroke={ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">{children}</G></Svg>; }
/** Whether a game has its own picture here; the rest show a plain "?" tile, so a caller can choose another motif. */
export const hasGameArt = (id: string) => hasWordArt(id) || hasArcadeArt(id) || hasGameHallArt(id) || id === "reef-sweep" || !!surfaces[id as IconId] || (learnIds.includes(id as LearnId) && !!additionalArt[id as LearnId]);
/** Decorative inside a labelled game control; never adds a second screen-reader stop. */
export function GameIcon({ id, size = 74, bare = false }: { id: IconId; size?: number; bare?: boolean }) {
  if (hasWordArt(id)) {
    const radius = bare ? Math.round(size * 0.2) : size / 4;
    return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, flexShrink: 0, borderRadius: radius, overflow: 'hidden', borderWidth: bare ? 1.5 : 1, borderColor: bare ? 'rgba(61, 43, 36, 0.16)' : '#3D2B2433', alignItems: 'center', justifyContent: 'center' }}><WordGameArt id={id} size={size}/></View>;
  }
  const surface = surfaces[id];
  if (hasGameHallArt(id)) {
    if (bare) {
      return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ width: size, height: size, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
        <GameHallArt id={id} size={size}/>
      </View>;
    }
    return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, flexShrink: 0, borderRadius: size / 4, borderWidth: 1, borderColor: "#3D2B2433",
        backgroundColor: surface ?? cream, alignItems: "center", justifyContent: "center" }}>
      <GameHallArt id={id} size={size * 0.92}/>
    </View>;
  }
  if (id === "reef-sweep" && PUZZLE_TILE_ART["reef-sweep"]) {
    if (bare) {
      return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ width: size, height: size, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
        <IllustratedArt source={PUZZLE_TILE_ART["reef-sweep"]} size={size}/>
      </View>;
    }
    return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, flexShrink: 0, borderRadius: size / 4, borderWidth: 1, borderColor: "#3D2B2433",
        backgroundColor: surface ?? cream, alignItems: "center", justifyContent: "center" }}>
      <IllustratedArt source={PUZZLE_TILE_ART["reef-sweep"]} size={size * 0.92}/>
    </View>;
  }
  if (hasArcadeArt(id)) {
    // An arcade game may draw its own still picture here (src/arcade/Art.tsx); the stickers keep the illustrated one.
    const Own = arcadeShelfArt(id);
    return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, flexShrink: 0, borderRadius: size / 4, borderWidth: 1, borderColor: "#3D2B2433",
        backgroundColor: surface ?? cream, alignItems: "center", justifyContent: "center" }}>
      {Own ? <Own size={size * 0.92}/> : <ArcadeArt id={id} size={size * 0.92}/>}
    </View>;
  }
  const Art = !surface && learnIds.includes(id as LearnId) ? additionalArt[id as LearnId] : undefined;
  return Art ? <Art size={size}/> : <Tile size={size} surface={surface ?? cream}><Scene id={id}/></Tile>;
}
const learnSubjectSurfaces: Readonly<Record<LearnSubjectId, string>> = {
  reading: "#E8EFF9",
  numbers: "#F7EBD0",
  science: "#DDEFF5",
  thinking: "#FBE6DC",
  coding: "#E3E9F7",
  chamoru: "#F5DCCC",
};
export function IslandIcon({ island, size = 74 }: { island: IslandIconId; size?: number }) {
  if (hasLearnSubjectArt(island)) {
    return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, flexShrink: 0, borderRadius: size / 4, borderWidth: 1, borderColor: "#3D2B2433",
        backgroundColor: learnSubjectSurfaces[island], alignItems: "center", justifyContent: "center" }}>
      <LearnSubjectArt id={island} size={size * 0.92}/>
    </View>;
  }
  const representative: Record<Exclude<IslandIconId, LearnSubjectId>, IconId> = { classic: "tic-tac-toe", arcade: "reef-builder", explore: "explore" };
  if (island === "classic") return <Tile size={size} surface="#DFECF7"><Scene id="tic-tac-toe"/></Tile>;
  if (island === "arcade") return <Tile size={size} surface="#CDE8E2"><G transform="translate(-4 -5) scale(.8)"><Blocks falling/></G><Circle cx={73} cy={72} r={17} fill={purple}/><Line d="M64 72H82M73 63V81" color={cream} width={5}/></Tile>;
  return <GameIcon id={representative[island]} size={size}/>;
}
