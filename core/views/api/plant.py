# core/views/api/plant.py

from django.http import JsonResponse, Http404
from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.db.models import Avg, Sum, Count, Q
from django.conf import settings
from datetime import timedelta
import logging

from ...models import Plant
from energy.models import DeviceConfiguration, DeviceMeasurement
from energy.services.misure import energia_oggi

logger = logging.getLogger(__name__)

@login_required
def get_plant_data(request, pk):
    """API per dati impianto in formato JSON"""
    try:
        # Verifica permessi in modo più completo e ottimizzato
        if request.user.is_staff:
            plant = get_object_or_404(Plant, pk=pk)
        else:
            # Query ottimizzata per evitare duplicati
            plant = get_object_or_404(
                Plant.objects.filter(
                    Q(owner=request.user) | 
                    Q(cer_configuration__memberships__user=request.user,
                      cer_configuration__memberships__is_active=True)
                ).distinct(),
                pk=pk
            )
        
        # Parametri di query - limita a max 48 ore
        try:
            hours = min(float(request.GET.get('hours', 24)), 48)
            interval = int(request.GET.get('interval', 600))  # Intervallo in secondi
        except (TypeError, ValueError):
            return JsonResponse({'error': 'Parametri hours/interval non validi'}, status=400)
        time_threshold = timezone.now() - timedelta(hours=hours)
        
        # Recupera dispositivo
        device = DeviceConfiguration.objects.filter(plant=plant).first()
        if not device:
            return JsonResponse({
                'error': 'Nessun dispositivo trovato',
                'detail': 'Non esistono dispositivi configurati per questo impianto'
            }, status=404)
            
        # Recupera ultima misurazione per potenza attuale
        # Le righe ENERGY hanno potenza 0: per potenza e grafico si usano solo le altre
        last_measurement = DeviceMeasurement.objects.filter(
            device=device
        ).exclude(measurement_type='ENERGY').order_by('-timestamp').first()
        
        # Recupera misurazioni per il grafico
        measurements = DeviceMeasurement.objects.filter(
            device=device,
            timestamp__gte=time_threshold
        ).exclude(measurement_type='ENERGY').order_by('timestamp')
        
        # Energia di oggi dall'energia oraria (kWh): prelievo e immissione
        daily_energy, daily_energy_in = energia_oggi([device])
        
        # Formatta dati per il grafico
        data = [{
            'timestamp': measurement.timestamp.isoformat(),
            'power': float(measurement.power),  # In Watt
            'quality': measurement.quality
        } for measurement in measurements]
        
        # Calcola statistiche
        stats = measurements.aggregate(
            avg_power=Avg('power'),
            count=Count('id')
        )
        
        # Power è in Watt, verrà convertito in kW nel frontend
        current_power = float(last_measurement.power) if last_measurement else 0
        
        response_data = {
            'plant_info': {
                'name': plant.name,
                'type': plant.get_plant_type_display(),
                'pod': plant.pod_code
            },
            'data': data,
            'time_range': {
                'start': time_threshold.isoformat(),
                'end': timezone.now().isoformat()
            },
            'stats': {
                'avg_power': float(stats['avg_power'] or 0),
                'count': stats['count']
            },
            'current_power': current_power,
            'daily_energy': float(daily_energy),
            'daily_energy_in': float(daily_energy_in),
            'last_update': last_measurement.timestamp.isoformat() if last_measurement else None
        }
        
        logger.info(f"Returning data for plant {pk}: {len(data)} measurements")
        return JsonResponse(response_data)
        
    except Http404:
        raise
    except Exception as e:
        logger.error(f"Error in get_plant_data: {str(e)}", exc_info=True)
        return JsonResponse({
            'error': 'Internal server error',
            'detail': str(e) if settings.DEBUG else None
        }, status=500)

@login_required
def plant_measurements_api(request, plant_id):
    """API per le misurazioni di un impianto"""
    try:
        # Verifica permessi con la stessa logica ottimizzata
        if request.user.is_staff:
            plant = get_object_or_404(Plant, id=plant_id)
        else:
            plant = get_object_or_404(
                Plant.objects.filter(
                    Q(owner=request.user) | 
                    Q(cer_configuration__memberships__user=request.user,
                      cer_configuration__memberships__is_active=True)
                ).distinct(),
                id=plant_id
            )
            
        # Recupera device
        device = DeviceConfiguration.objects.filter(plant=plant).first()
        if not device:
            return JsonResponse({
                'error': 'Dispositivo non trovato',
                'detail': 'Non esistono dispositivi configurati per questo impianto'
            }, status=404)
            
        # Parametri temporali
        try:
            hours = min(int(request.GET.get('hours', 24)), 48)  # Max 48h
        except (TypeError, ValueError):
            return JsonResponse({'error': 'Parametro hours non valido'}, status=400)
        time_threshold = timezone.now() - timedelta(hours=hours)
        
        # Recupera misurazioni
        measurements = DeviceMeasurement.objects.filter(
            device=device,
            timestamp__gte=time_threshold
        ).order_by('timestamp')
        
        return JsonResponse({
            'data': [{
                'timestamp': m.timestamp.isoformat(),
                'power': float(m.power),
                'voltage': float(m.voltage),
                'current': float(m.current),
                'energy_total': float(m.energy_total),
                'quality': m.quality
            } for m in measurements],
            'plant_info': {
                'name': plant.name,
                'type': plant.plant_type,
                'pod': plant.pod_code
            },
            'stats': {
                'total_points': measurements.count(),
                'avg_power': float(measurements.aggregate(
                    avg=Avg('power')
                )['avg'] or 0)
            }
        })
        
    except Http404:
        raise
    except Exception as e:
        logger.error(f"Error in plant_measurements_api: {str(e)}", exc_info=True)
        return JsonResponse({
            'error': 'Internal server error',
            'detail': str(e) if settings.DEBUG else None
        }, status=500)