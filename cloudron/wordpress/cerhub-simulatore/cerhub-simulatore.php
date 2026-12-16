<?php
/**
 * Plugin Name: CER Hub – Simulatore fotovoltaico condominiale
 * Description: Shortcode [cerhub_simulatore_condominio] per la pagina Condomìni: stima di costi, benefici, rate e tempo di rientro di un impianto fotovoltaico condominiale, con riepilogo PDF di una pagina. Il calcolo avviene nel browser, senza servizi esterni e senza raccolta di dati.
 * Version: 1.0.0
 * Author: CER Hub
 * License: GPL-2.0-or-later
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'CERHUB_SIMULATORE_VERSION', '1.0.0' );

function cerhub_simulatore_registra() {
	$base = plugin_dir_url( __FILE__ );
	wp_register_style( 'cerhub-simulatore', $base . 'simulatore.css', array(), CERHUB_SIMULATORE_VERSION );
	wp_register_script( 'cerhub-simulatore-modello', $base . 'modello.js', array(), CERHUB_SIMULATORE_VERSION, true );
	wp_register_script( 'cerhub-simulatore', $base . 'simulatore.js', array( 'cerhub-simulatore-modello' ), CERHUB_SIMULATORE_VERSION, true );
}
add_action( 'wp_enqueue_scripts', 'cerhub_simulatore_registra' );

function cerhub_simulatore_shortcode( $atts ) {
	$atts = shortcode_atts( array( 'contatto' => home_url( '/partecipa/' ) ), $atts, 'cerhub_simulatore_condominio' );
	wp_enqueue_style( 'cerhub-simulatore' );
	wp_enqueue_script( 'cerhub-simulatore' );
	$html  = '<div class="chsim" data-chsim="1" data-contatto="' . esc_url( $atts['contatto'] ) . '">';
	$html .= '<p class="chsim-statico">Per usare il simulatore serve JavaScript attivo nel browser. In alternativa scrivici a info@cerhub.it: prepariamo noi la stima per il tuo condominio.</p>';
	$html .= '</div>';
	return $html;
}
add_shortcode( 'cerhub_simulatore_condominio', 'cerhub_simulatore_shortcode' );
