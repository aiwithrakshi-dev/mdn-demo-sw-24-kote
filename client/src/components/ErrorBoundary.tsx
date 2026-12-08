/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { Component, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { APP_NAME } from '@shared/credits';
import { Credit, FortMark } from './kote/brand';
export default class ErrorBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){if(!this.state.failed)return this.props.children;return <main className="public-content landing-wrap"><a className="brand" href="/" aria-label={`${APP_NAME} home`}><FortMark/>{APP_NAME}</a><article className="error-box" role="alert"><h1>This page hit an unexpected problem.</h1><p>Your saved workspace data is still in the database. Reload to try again.</p><button className="btn btn-primary" onClick={()=>window.location.reload()}><RotateCcw size={16}/> Reload page</button></article><Credit/></main>;}
}
